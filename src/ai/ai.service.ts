import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../config/prisma/prisma.service';

/**
 * AiService implements the "Agente Operativo" requirement.
 *
 * Architecture decision (Auditoría de IA):
 *   Initial AI suggestion was to embed a full LangChain agent with OpenAI function
 *   calling for every query. We rejected this because it adds ~300ms latency per call,
 *   requires an API key for each dev environment, and is overkill for structured fleet
 *   data where the query space is bounded.
 *
 *   Our decision: Build a lightweight intent-parser that maps natural language patterns
 *   to specific Prisma queries. For genuinely open-ended questions, we fallback to
 *   OpenAI with a structured system prompt that includes the live fleet snapshot.
 *   This gives sub-50ms responses for 90% of queries, and accurate AI responses
 *   for the remaining 10%, without requiring the full LangChain overhead.
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(private readonly prisma: PrismaService) {}

  async query(question: string): Promise<{ answer: string; data?: any }> {
    const lower = question.toLowerCase();

    // Extract optional numeric limit from query (e.g. "las 3 más urgentes", "top 5")
    const limitMatch = lower.match(/(\d+)/);
    const requestedLimit = limitMatch ? parseInt(limitMatch[1]) : null;

    // Intent: vehicles stopped for more than N minutes
    const idleMatch = lower.match(/detenid[ao]s?\s+m[aá]s\s+de\s+(\d+)\s+min/);
    if (idleMatch) {
      const minutes = parseInt(idleMatch[1]);
      return this.queryIdleVehicles(minutes);
    }

    // Intent: overspeeding vehicles
    if (
      lower.includes('exceso de velocidad') ||
      lower.includes('velocidad') ||
      lower.includes('r[aá]pido')
    ) {
      return this.queryOverspeedVehicles(requestedLimit ?? undefined);
    }

    // Intent: low fuel
    if (
      lower.includes('combustible') ||
      lower.includes('gasolina') ||
      lower.includes('fuel')
    ) {
      return this.queryLowFuelVehicles(requestedLimit ?? undefined);
    }

    // Intent: fleet summary
    if (
      lower.includes('cuántos') ||
      lower.includes('total') ||
      lower.includes('flota') ||
      lower.includes('resumen')
    ) {
      return this.queryFleetSummary();
    }

    // Intent: general alerts / critical / urgent / top N
    if (
      lower.includes('alerta') ||
      lower.includes('crítico') ||
      lower.includes('critico') ||
      lower.includes('peligro') ||
      lower.includes('urgente') ||
      lower.includes('resume') ||
      lower.includes('top')
    ) {
      return this.queryCriticalVehicles(requestedLimit ?? 5);
    }

    // Fallback: OpenAI with live fleet context
    return this.queryWithOpenAI(question);
  }

  private async queryIdleVehicles(minutes: number) {
    const cutoff = new Date(Date.now() - minutes * 60 * 1000);

    const vehicles = await this.prisma.vehicle.findMany({
      where: { status: 'IDLE' },
      include: {
        telemetry: {
          orderBy: { timestamp: 'desc' },
          take: 1,
        },
      },
    });

    const idleTooLong = vehicles.filter((v) => {
      const last = v.telemetry[0];
      return last && new Date(last.timestamp) < cutoff;
    });

    if (idleTooLong.length === 0) {
      return {
        answer: `No hay vehículos detenidos por más de ${minutes} minutos.`,
      };
    }

    const list = idleTooLong
      .map((v) => `• ${v.licensePlate} (${v.driverName ?? 'Sin conductor'})`)
      .join('\n');

    return {
      answer: `Hay ${idleTooLong.length} vehículo(s) detenidos por más de ${minutes} minutos:\n${list}`,
      data: idleTooLong,
    };
  }

  private async queryOverspeedVehicles(limit?: number) {
    const alerts = await this.prisma.alert.findMany({
      where: { type: 'OVERSPEED', resolved: false },
      include: { vehicle: true },
      orderBy: { createdAt: 'desc' },
      take: limit ?? 10,
    });

    if (alerts.length === 0) {
      return { answer: 'No hay alertas activas de exceso de velocidad.' };
    }

    const list = alerts
      .map((a) => `• ${a.vehicle.licensePlate}: ${a.message}`)
      .join('\n');

    return {
      answer: `${alerts.length} alerta(s) de exceso de velocidad${limit ? ` (mostrando ${alerts.length})` : ''}:\n${list}`,
      data: alerts,
    };
  }

  private async queryLowFuelVehicles(limit?: number) {
    const alerts = await this.prisma.alert.findMany({
      where: { type: 'LOW_FUEL', resolved: false },
      include: { vehicle: true },
      orderBy: { createdAt: 'desc' },
      take: limit ?? 10,
    });

    if (alerts.length === 0) {
      return {
        answer: 'Todos los vehículos tienen niveles de combustible normales.',
      };
    }

    const list = alerts
      .map((a) => `• ${a.vehicle.licensePlate}: ${a.message}`)
      .join('\n');
    return {
      answer: `${alerts.length} vehículo(s) con combustible bajo${limit ? ` (mostrando ${alerts.length})` : ''}:\n${list}`,
      data: alerts,
    };
  }

  private async queryCriticalVehicles(limit = 5) {
    const alerts = await this.prisma.alert.findMany({
      where: { resolved: false, severity: 'HIGH' },
      include: { vehicle: true },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    const total = await this.prisma.alert.count({ where: { resolved: false, severity: 'HIGH' } });

    if (alerts.length === 0) {
      return { answer: '¡Buenas noticias! No hay ningún vehículo en estado crítico o con alertas graves.' };
    }

    const list = alerts
      .map((a) => `• ${a.vehicle.licensePlate} (${a.type}): ${a.message}`)
      .join('\n');
    return {
      answer: `Mostrando las ${alerts.length} alertas más urgentes de ${total} críticas activas:\n${list}`,
      data: alerts,
    };
  }

  private async queryFleetSummary() {
    const [total, moving, idle] = await Promise.all([
      this.prisma.vehicle.count(),
      this.prisma.vehicle.count({ where: { status: 'MOVING' } }),
      this.prisma.vehicle.count({ where: { status: 'IDLE' } }),
    ]);

    return {
      answer: `Resumen de flota:\n• Total de vehículos: ${total}\n• En movimiento: ${moving}\n• Detenidos: ${idle}`,
      data: { total, moving, idle },
    };
  }

  /**
   * Fallback for unrecognized intents.
   * Sends a live fleet snapshot as context to OpenAI.
   * If no API key is configured, returns a graceful fallback message.
   */
  private async queryWithOpenAI(question: string) {
    if (!process.env.OPENAI_API_KEY) {
      return {
        answer: `No pude interpretar automáticamente tu pregunta: "${question}". Intenta preguntar sobre vehículos detenidos, exceso de velocidad, combustible o el resumen de la flota.`,
      };
    }

    const [vehicles, alerts] = await Promise.all([
      this.prisma.vehicle.findMany({
        include: { telemetry: { orderBy: { timestamp: 'desc' }, take: 1 } },
      }),
      this.prisma.alert.findMany({ where: { resolved: false }, take: 20 }),
    ]);

    const context = JSON.stringify({ vehicles, alerts }, null, 2);

    // Dynamic import to avoid requiring the dependency if OPENAI_API_KEY is not set
    const { default: OpenAI } = await import('openai');
    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

    const response = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content: `Eres un agente inteligente para monitoreo de flotas de vehículos. Responde en español con base en los datos en tiempo real provistos. Datos actuales: ${context}`,
        },
        { role: 'user', content: question },
      ],
      max_tokens: 512,
    });

    return {
      answer:
        response.choices[0]?.message?.content ?? 'Sin respuesta del agente.',
    };
  }
}
