import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { Kafka, Producer, Consumer, Partitioners, logLevel } from 'kafkajs';

const KAFKA_BROKER = process.env.KAFKA_BROKER || 'localhost:9092';
const CLIENT_ID = 'simon-movilidad-backend';
const TELEMETRY_TOPIC = 'telemetry.ingest';

/**
 * KafkaService handles both the Producer (publishing incoming telemetry events)
 * and Consumer (reading events for processing and persistence).
 *
 * Architecture note: By separating Producer/Consumer into a single service,
 * we keep a clean interface while the Kafka connection logic lives in one place.
 */
@Injectable()
export class KafkaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(KafkaService.name);
  private readonly kafka: Kafka;
  private producer: Producer;
  private consumer: Consumer;

  constructor() {
    this.kafka = new Kafka({
      clientId: CLIENT_ID,
      brokers: [KAFKA_BROKER],
      logLevel: logLevel.ERROR,
    });

    this.producer = this.kafka.producer({
      createPartitioner: Partitioners.LegacyPartitioner,
    });

    this.consumer = this.kafka.consumer({ groupId: 'telemetry-processor-group' });
  }

  async onModuleInit() {
    await this.producer.connect();
    this.logger.log('Kafka Producer connected.');
    await this.consumer.connect();
    this.logger.log('Kafka Consumer connected.');
  }

  async onModuleDestroy() {
    await this.producer.disconnect();
    await this.consumer.disconnect();
  }

  /**
   * Publishes a telemetry event to the Kafka topic.
   * The endpoint handler calls this and immediately returns a 202 Accepted,
   * decoupling the HTTP response from the database write.
   */
  async publishTelemetry(payload: object): Promise<void> {
    await this.producer.send({
      topic: TELEMETRY_TOPIC,
      messages: [{ value: JSON.stringify(payload) }],
    });
  }

  /**
   * Subscribes a handler function to process messages from the telemetry topic.
   * Retries every 5s if the topic doesn't exist yet (first-time setup scenario).
   * The topic is auto-created by Kafka when the Producer first sends a message.
   */
  async subscribeTelemetry(handler: (payload: any) => Promise<void>): Promise<void> {
    const trySubscribe = async (attempt: number): Promise<void> => {
      try {
        await this.consumer.subscribe({ topic: TELEMETRY_TOPIC, fromBeginning: false });
        await this.consumer.run({
          eachMessage: async ({ message }) => {
            if (!message.value) return;
            const payload = JSON.parse(message.value.toString());
            await handler(payload);
          },
        });
        this.logger.log(`Subscribed to topic: ${TELEMETRY_TOPIC}`);
      } catch (err: any) {
        if (err?.type === 'UNKNOWN_TOPIC_OR_PARTITION' && attempt < 20) {
          this.logger.warn(
            `Topic "${TELEMETRY_TOPIC}" not ready yet, retrying in 5s (attempt ${attempt})...`,
          );
          await new Promise((r) => setTimeout(r, 5000));
          return trySubscribe(attempt + 1);
        }
        throw err;
      }
    };

    await trySubscribe(1);
  }

  get topicName() {
    return TELEMETRY_TOPIC;
  }
}
