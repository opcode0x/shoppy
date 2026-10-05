# Use Shoppy in the Gemini mobile app

There are two parts to the mobile integration:

1. **Instructions:** On a computer, open [gemini.google.com](https://gemini.google.com) → **Settings → Skills → Upload** and upload [Shoppy's `SKILL.md`](../.gemini/skills/shoppy-shopping-list/SKILL.md). The uploaded skill can be used in the Gemini iPhone app. If your account still shows Gems instead of Skills, create a Gem on the web and paste the instructions below the file's YAML frontmatter.
2. **Live shopping lists:** On a computer, open **Settings → Connected Apps → Custom apps → Add a custom app** and enter your public HTTPS MCP URL, such as `https://shoppy.example.com/mcp`. Shoppy supports Dynamic Client Registration, so leave **Advanced features** closed; Gemini obtains its own OAuth client ID and credentials automatically. Sign in with your Shoppy account when prompted. After account linking, choose `@Shoppy` in a Gemini chat on your phone. The skill alone cannot read or change your lists.

Gemini Apps currently requires manual confirmation for actions that change data. Shoppy marks its list-viewing tools as read-only so Gemini can identify them correctly; Gemini controls whether it asks before those reads. Shoppy advertises its app icon through MCP server metadata, though Gemini may choose its own placeholder. Reconnect the custom app if Gemini has cached the older server details.

Google currently limits custom apps to personal Google Accounts for adults in the US, with English selected and Keep Activity enabled. The Custom apps option is unavailable for an account in Portugal. Google says custom apps are added on the web and then used in its mobile app. If Google's account-linking page shows a 500 before Shoppy's sign-in page appears, retry from Gemini's Connected Apps settings and check these account requirements. If it persists after Gemini successfully registers an OAuth client, report the failed account link to Google through Gemini's **Settings & help → Send feedback**, including the screenshot and time. See [Google's skill setup](https://support.google.com/gemini/answer/17094296), [custom app setup](https://support.google.com/gemini/answer/17209137), and [feedback instructions](https://support.google.com/gemini/answer/13275746).

**Connection requirements:** The MCP endpoint must be publicly reachable over HTTPS and advertise OAuth Dynamic Client Registration. A Gemini App skill or Gem contains instructions, not an MCP connection; Google's uploaded skill scripts cannot make external requests. Putting a Shoppy API token in skill or Gem instructions therefore will not connect it to Shoppy, and would expose the token in those instructions. Gemini CLI can connect directly using the existing MCP configuration below.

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
