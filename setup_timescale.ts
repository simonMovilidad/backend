import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Converting TelemetryEvent to hypertable...');
  try {
    await prisma.$executeRawUnsafe(`SELECT create_hypertable('"TelemetryEvent"', 'timestamp');`);
    console.log('Successfully converted TelemetryEvent to a hypertable!');
  } catch (e: any) {
    if (e.message.includes('already a hypertable')) {
      console.log('TelemetryEvent is already a hypertable.');
    } else {
      console.error('Error:', e.message);
    }
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
