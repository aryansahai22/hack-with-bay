import 'dotenv/config';
import { Composio } from '@composio/core';

const DEFAULT_USER_ID = 'hackwithbay-demo-user';

function usage() {
  console.log(`Usage:
  npm run composio -- status [toolkit...]
  npm run composio -- connect <toolkit> [alias]
  npm run composio -- search <toolkit> <query...>
  npm run composio -- execute <toolSlug> [jsonArguments]
  npm run composio -- accounts [toolkit]

Examples:
  npm run composio -- status gmail
  npm run composio -- connect gmail work-gmail
  npm run composio -- search gmail "fetch recent emails"
  npm run composio -- execute GMAIL_FETCH_EMAILS '{"max_results":5}'
  npm run composio -- accounts gmail
`);
}

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing ${name} in .env`);
  }
  return value;
}

function parseJsonArguments(raw) {
  if (!raw) {
    return {};
  }

  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`Could not parse jsonArguments: ${error.message}`);
  }
}

function safeJson(value) {
  return JSON.stringify(value, null, 2);
}

async function createSession(composio, userId, toolkits = []) {
  const uniqueToolkits = [...new Set(toolkits.filter(Boolean))];

  return composio.sessions.create(userId, {
    toolkits: uniqueToolkits.length > 0 ? uniqueToolkits : undefined,
    manageConnections: false,
  });
}

async function main() {
  const [, , command, ...args] = process.argv;

  if (!command || command === 'help' || command === '--help') {
    usage();
    return;
  }

  const composio = new Composio({
    apiKey: requireEnv('COMPOSIO_API_KEY'),
  });

  const userId = process.env.COMPOSIO_USER_ID || DEFAULT_USER_ID;

  if (command === 'status') {
    const toolkits = args.length > 0 ? args : ['gmail'];
    const session = await createSession(composio, userId, toolkits);
    const result = await session.toolkits({ toolkits });

    console.log(`User ID: ${userId}`);
    console.log(`Session ID: ${session.sessionId}`);
    console.log(safeJson(result.items.map((toolkit) => ({
      slug: toolkit.slug,
      name: toolkit.name,
      connected: Boolean(toolkit.connection?.connectedAccount),
      active: Boolean(toolkit.connection?.isActive),
      connectedAccountId: toolkit.connection?.connectedAccount?.id ?? null,
      status: toolkit.connection?.connectedAccount?.status ?? null,
      composioManagedAuth: toolkit.connection?.authConfig?.isComposioManaged ?? null,
    }))));
    return;
  }

  if (command === 'connect') {
    const [toolkit, alias] = args;
    if (!toolkit) {
      throw new Error('connect requires a toolkit, for example: gmail');
    }

    const session = await createSession(composio, userId, [toolkit]);
    const connectionRequest = await session.authorize(toolkit, alias ? { alias } : undefined);

    console.log(`User ID: ${userId}`);
    console.log(`Session ID: ${session.sessionId}`);
    console.log(`Toolkit: ${toolkit}`);
    console.log(`Connect URL: ${connectionRequest.redirectUrl}`);
    console.log('Open the Connect URL, approve access, then run:');
    console.log(`  npm run composio -- status ${toolkit}`);
    return;
  }

  if (command === 'search') {
    const [toolkit, ...queryParts] = args;
    if (!toolkit || queryParts.length === 0) {
      throw new Error('search requires a toolkit and query, for example: gmail "fetch recent emails"');
    }

    const session = await createSession(composio, userId, [toolkit]);
    const result = await session.search({
      toolkits: [toolkit],
      query: queryParts.join(' '),
    });

    console.log(safeJson(result));
    return;
  }

  if (command === 'execute') {
    const [toolSlug, jsonArguments] = args;
    if (!toolSlug) {
      throw new Error('execute requires a tool slug, for example: GMAIL_FETCH_EMAILS');
    }

    const toolkit = toolSlug.split('_')[0].toLowerCase();
    const session = await createSession(composio, userId, [toolkit]);
    const result = await session.execute(toolSlug, parseJsonArguments(jsonArguments));

    console.log(safeJson(result));
    return;
  }

  if (command === 'accounts') {
    const [toolkit] = args;
    const query = toolkit ? { toolkit_slug: toolkit } : undefined;
    const result = await composio.connectedAccounts.list(query);

    console.log(safeJson(result.items?.map((account) => ({
      id: account.id,
      status: account.status,
      toolkit: account.toolkit?.slug ?? account.toolkit_slug ?? null,
      userId: account.user_id ?? account.userId ?? account.entity_id ?? null,
      alias: account.alias ?? null,
      authConfigId: account.auth_config?.id ?? account.authConfig?.id ?? null,
    })) ?? result));
    return;
  }

  throw new Error(`Unknown command: ${command}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
