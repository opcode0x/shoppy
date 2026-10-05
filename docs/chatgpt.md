# Use Shoppy in ChatGPT mobile

Shoppy exposes an authenticated MCP endpoint at your public HTTPS URL, such as `https://shoppy.example.com/mcp`. The server supports OAuth account linking for ChatGPT. Shoppy accounts are still created by the server administrator; OAuth does not enable public signup.

## Connect your account

1. In ChatGPT on the web, enable **Developer mode** in **Settings → Security and login**.
2. Open **Plugins**, select **+**, and add your public HTTPS MCP URL as a Streamable HTTP MCP server. Name it **Shoppy**.
3. When ChatGPT asks to connect, sign in with your Shoppy email and password and approve access to your shopping lists.
4. In the ChatGPT mobile app, open a new chat, select the Shoppy plugin, and ask, for example, “What is on my shopping list?” or “Add milk to my shopping list.”

Plugin availability depends on your ChatGPT account and workspace settings. OpenAI's [plugin guide](https://learn.chatgpt.com/docs/plugins) says plugins available to your account can be used on mobile. Its [MCP quickstart](https://developers.openai.com/plugins/build/app-quickstart) describes adding an MCP connection through ChatGPT on the web.

## Server setup

Set `SHOPPY_MCP_RESOURCE` to the public HTTPS MCP URL, for example `https://shoppy.example.com/mcp`, in `apps/api/.env`. Run `npm run db:migrate -w @shoppy/api` to add the OAuth tables, then restart the API. The public hostname must route `/.well-known/*`, `/oauth/*`, `/api/auth/*`, and `/mcp` to the same API process. OAuth needs the public HTTPS hostname for discovery and account linking; a LAN or Tailscale URL is not sufficient for ChatGPT.

Existing Shoppy API tokens continue to work for clients that can send their own `Authorization` header. ChatGPT uses OAuth instead. Do not paste a Shoppy API token into a ChatGPT prompt or plugin description.
