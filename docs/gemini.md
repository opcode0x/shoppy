# Use Shoppy in the Gemini mobile app

There are two parts to the mobile integration:

1. **Instructions:** On a computer, open [gemini.google.com](https://gemini.google.com) → **Settings → Skills → Upload** and upload [Shoppy's `SKILL.md`](../.gemini/skills/shoppy-shopping-list/SKILL.md). The uploaded skill can be used in the Gemini iPhone app. If your account still shows Gems instead of Skills, create a Gem on the web and paste the instructions below the file's YAML frontmatter.
2. **Live shopping lists:** On a computer, open **Settings → Connected Apps → Custom apps → Add a custom app** and connect Shoppy's MCP server. After account linking, choose `@Shoppy` in a Gemini chat on your phone. The skill alone cannot read or change your lists.

Google currently limits custom apps to personal Google Accounts for adults in the US, with English selected and Keep Activity enabled. The Custom apps option may not appear on every account. Google says custom apps are added on the web and then used in its mobile app. See [Google's skill setup](https://support.google.com/gemini/answer/17094296) and [custom app setup](https://support.google.com/gemini/answer/17209137).

**Connection status:** Shoppy's MCP endpoint is now publicly reachable at `https://shoppy.example.com/mcp` through a Cloudflare Tunnel. The Gemini mobile app still has no connected Shoppy account: the endpoint accepts a Shoppy session or personal API token, while Google's custom app setup uses an OAuth account-linking flow. Public HTTPS access and API tokens solve reachability and manual MCP credentials, but do not provide OAuth. Do not enter a Shoppy password or API token into a Gemini skill or chat.

## Gemini CLI: connect to Shoppy

Run Gemini CLI from this repository. Its [project settings](../.gemini/settings.json) already configure the Streamable HTTP MCP server without storing a credential in the repo. Gemini CLI expands the `SHOPPY_MCP_URL` and `SHOPPY_MCP_TOKEN` environment variables in that configuration.

In the Shoppy iOS app, open **Account → API Tokens → New**. Name the token “Gemini CLI,” choose an expiration, and copy it. The app shows the full value only once. Then set the token in your local shell:

```bash
export SHOPPY_MCP_URL=https://shoppy.example.com/mcp
read -rsp 'Paste Shoppy API token: ' SHOPPY_MCP_TOKEN; echo
export SHOPPY_MCP_TOKEN
```

Then start `gemini` from the repository root. Run `/mcp` to check the Shoppy connection and `/skills list` to confirm that `shoppy-shopping-list` is available. Try “What's on my shopping list?” or “Add two cartons of milk and apples to Shopping.” Keep API tokens out of commits, chat messages, and screenshots. Revoke the token in the app when you no longer need it.

For CLI details, see [Gemini's MCP settings](https://geminicli.com/docs/tools/mcp-server/). Never put an API token in the skill instructions.
