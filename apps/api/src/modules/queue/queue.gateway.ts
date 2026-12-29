import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Server, Socket } from 'socket.io';
import { PrismaService } from '../../prisma/prisma.service';
import { getAllowedOrigins, getJwtAccessSecret } from '../../common/utils/security.util';
import { SOCKET_EVENTS } from '@caregrid/shared';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BRANCH_CODE_REGEX = /^[A-Z0-9-]{2,16}$/;

interface SocketAuthContext {
  userId?: string;
  role?: string;
  branchId?: string | null;
  patientId?: string | null;
  doctorProfileId?: string | null;
}

@WebSocketGateway({
  cors: {
    origin: getAllowedOrigins(),
    credentials: true,
  },
  transports: ['websocket', 'polling'],
})
export class QueueGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(QueueGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: Socket) {
    const token =
      (client.handshake.auth?.token as string | undefined) ||
      (client.handshake.headers.authorization?.replace(/^Bearer\s+/i, '') ?? undefined);

    if (!token) {
      // Unauthenticated sockets are allowed ONLY for public privacy-safe kiosk displays
      client.data.auth = {} as SocketAuthContext;
      return;
    }

    try {
      const payload = this.jwtService.verify<{ sub: string; role: string }>(token, {
        secret: getJwtAccessSecret(this.configService),
      });

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        include: {
          patientProfile: { select: { id: true } },
          doctorProfile: { select: { id: true } },
        },
      });

      if (user && user.isActive) {
        client.data.auth = {
          userId: user.id,
          role: user.role,
          branchId: user.branchId,
          patientId: user.patientProfile?.id ?? null,
          doctorProfileId: user.doctorProfile?.id ?? null,
        } as SocketAuthContext;

        // Auto-join user's personal & branch rooms
        await client.join(`user:${user.id}`);
        if (user.patientProfile?.id) {
          await client.join(`patient:${user.patientProfile.id}`);
        }
        if (user.branchId) {
          await client.join(`branch:${user.branchId}`);
        }
      }
    } catch {
      client.data.auth = {} as SocketAuthContext;
    }
  }

  handleDisconnect(_client: Socket) {
    // Cleanup handled automatically by Socket.IO
  }

  @SubscribeMessage('join:kiosk')
  async handleJoinKiosk(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { branchCode: string },
  ) {
    if (!payload?.branchCode || typeof payload.branchCode !== 'string') return { ok: false };
    const code = payload.branchCode.trim().toUpperCase();
    if (!BRANCH_CODE_REGEX.test(code)) {
      return { ok: false, error: 'Invalid branch code format' };
    }
    await client.join(`kiosk:${code}`);
    return { ok: true, room: `kiosk:${code}` };
  }

  @SubscribeMessage('join:branch')
  async handleJoinBranch(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { branchId: string },
  ) {
    const auth = (client.data.auth || {}) as SocketAuthContext;
    if (!auth.userId || auth.role === 'PATIENT') {
      return { ok: false, error: 'Unauthorized room subscription' };
    }
    if (!payload?.branchId || !UUID_REGEX.test(payload.branchId)) {
      return { ok: false, error: 'Invalid branchId' };
    }
    await client.join(`branch:${payload.branchId}`);
    return { ok: true, room: `branch:${payload.branchId}` };
  }

  @SubscribeMessage('join:queue')
  async handleJoinQueue(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { branchId: string; doctorId: string },
  ) {
    const auth = (client.data.auth || {}) as SocketAuthContext;
    // Patients receive privacy-isolated updates in their personal patient:<id> room only
    if (!auth.userId || auth.role === 'PATIENT') {
      return { ok: false, error: 'Staff authorization required for queue room' };
    }
    if (
      !payload?.branchId ||
      !payload?.doctorId ||
      !UUID_REGEX.test(payload.branchId) ||
      !UUID_REGEX.test(payload.doctorId)
    ) {
      return { ok: false, error: 'Invalid room identifiers' };
    }
    const room = `queue:${payload.branchId}:${payload.doctorId}`;
    await client.join(room);
    return { ok: true, room };
  }

  emitQueueUpdate(params: {
    branchId: string;
    branchCode: string;
    doctorId: string;
    queueSnapshot: unknown;
    kioskSnapshot: unknown;
    affectedPatientIds?: string[];
  }) {
    if (!this.server) return;
    this.server
      .to(`branch:${params.branchId}`)
      .to(`queue:${params.branchId}:${params.doctorId}`)
      .emit(SOCKET_EVENTS.QUEUE_UPDATED, params.queueSnapshot);

    // Public kiosk receives ONLY PHI-stripped token board
    this.server
      .to(`kiosk:${params.branchCode.toUpperCase()}`)
      .emit(SOCKET_EVENTS.QUEUE_UPDATED, params.kioskSnapshot);

    for (const pid of params.affectedPatientIds || []) {
      this.server.to(`patient:${pid}`).emit(SOCKET_EVENTS.QUEUE_UPDATED, {
        doctorId: params.doctorId,
        branchId: params.branchId,
        timestamp: new Date().toISOString(),
      });
    }
  }

  emitDisruption(params: {
    branchId?: string | null;
    doctorId: string;
    affectedPatientIds: string[];
    payload: unknown;
  }) {
    if (!this.server) return;
    if (params.branchId) {
      this.server
        .to(`branch:${params.branchId}`)
        .emit(SOCKET_EVENTS.DISRUPTION_CREATED, params.payload);
    }
    for (const pid of params.affectedPatientIds) {
      this.server
        .to(`patient:${pid}`)
        .emit(SOCKET_EVENTS.DISRUPTION_CREATED, params.payload);
    }
    this.logger.log(
      `Broadcasted schedule disruption for doctor ${params.doctorId} to ${params.affectedPatientIds.length} patients`,
    );
  }

  emitNotification(params: {
    recipientUserId?: string | null;
    patientId?: string | null;
    branchId?: string | null;
    notification: unknown;
  }) {
    if (!this.server) return;
    if (params.recipientUserId) {
      this.server
        .to(`user:${params.recipientUserId}`)
        .emit(SOCKET_EVENTS.NOTIFICATION_CREATED, params.notification);
    }
    if (params.patientId) {
      this.server
        .to(`patient:${params.patientId}`)
        .emit(SOCKET_EVENTS.NOTIFICATION_CREATED, params.notification);
    }
  }

  emitDiagnosticUpdate(params: {
    branchId: string;
    patientId: string;
    orderId: string;
    status: string;
  }) {
    if (!this.server) return;
    this.server.to(`branch:${params.branchId}`).emit(SOCKET_EVENTS.DIAGNOSTIC_UPDATED, params);
    if (params.status === 'APPROVED_PUBLISHED') {
      this.server.to(`patient:${params.patientId}`).emit(SOCKET_EVENTS.DIAGNOSTIC_UPDATED, params);
    }
  }
}
