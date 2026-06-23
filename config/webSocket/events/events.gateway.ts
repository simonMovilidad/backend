import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';

/**
 * EventsGateway is the WebSocket server that broadcasts real-time updates
 * to all connected dashboard clients.
 *
 * Events emitted:
 *  - 'telemetry.update'  → new GPS coordinate received and persisted
 *  - 'alert.new'         → an anomaly (e.g. OVERSPEED) was detected
 */
@WebSocketGateway({
  cors: { origin: '*' },
  namespace: '/events',
})
export class EventsGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  private server: Server;

  private readonly logger = new Logger(EventsGateway.name);

  afterInit() {
    this.logger.log('WebSocket Gateway initialized at /events');
  }

  handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  /** Called by TelemetryService after a successful DB write */
  emitTelemetry(payload: any) {
    this.server.emit('telemetry.update', payload);
  }

  /** Called by TelemetryService when an anomaly is detected */
  emitAlerts(alerts: any[]) {
    this.server.emit('alert.new', alerts);
  }
}
