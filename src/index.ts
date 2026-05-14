import { createCliApplication } from './interfaces/cli/application.js';

interface ParsedCliArgs {
  url?: string;
  tenantId?: string;
  collectionName?: string;
}

function parseArgs(argv: string[]): ParsedCliArgs {
  let url: string | undefined;
  let tenantId: string | undefined;
  let collectionName: string | undefined;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--tenant-id') {
      tenantId = argv[index + 1];
      index += 1;
      continue;
    }

    if (arg.startsWith('--tenant-id=')) {
      tenantId = arg.slice('--tenant-id='.length);
      continue;
    }

    if (arg === '--collection') {
      collectionName = argv[index + 1];
      index += 1;
      continue;
    }

    if (arg.startsWith('--collection=')) {
      collectionName = arg.slice('--collection='.length);
      continue;
    }

    if (!url) {
      url = arg;
    }
  }

  return { url, tenantId, collectionName };
}

async function main() {
  const app = createCliApplication();
  const { url, tenantId, collectionName } = parseArgs(process.argv.slice(2));
  const summary = url
    ? await app.runLiveUrl(url, { tenantId, collectionName })
    : await app.runExample({ tenantId, collectionName });
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
