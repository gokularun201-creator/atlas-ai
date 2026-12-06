# Atlas (web)

A web version of the Atlas assistant UI, styled after the Atlas Android app (same palette, light/dark, 6 accents, chat drawer):

- **Chat** with your own AI model (Gemini, Anthropic, OpenAI, OpenRouter, Groq, APInex or any OpenAI-compatible API), conversation history, pin/archive/rename/delete, search, markdown replies.
- **Phone control**: run tasks on the Atlas Android app from the chat, with live task cards (status, questions, answers, cancel).
- **Memory & skills**, saved and scheduled tasks, personas, usage, backup/restore, theme and accent.

The Atlas Android app is a renamed fork of [Mika](https://github.com/wangzan101/Mika) by wangzan101 (Apache-2.0). This repo contains none of its code.

## Deploy to Vercel

```bash
npm i -g vercel
vercel login
vercel --prod
```

Or import this repo at vercel.com/new (no build settings needed, it is static files plus `api/` functions).
Then set the project name to `atlas-ai` to get `atlas-ai.vercel.app` (if free).

### Environment variable (strongly recommended)

| Name | Purpose |
| --- | --- |
| `ATLAS_ACCESS_CODE` | Secret code required by `/api/*`. Without it anyone with your URL can use the proxy. Enter it with the 🔒 button on the site. |

## Phone remote: how the connection works

Atlas’s MCP server is only reachable on USB, same Wi-Fi, or a private VPN, and it refuses mobile data. Vercel can’t reach those. You need a public **https** address in front of it:

- **Atlas’s self-hosted gateway** (recommended): see `companions/relay/README.md` in the Atlas repo. Pair it under Atlas → Settings → Advanced → Connect a computer → MCP → Remote.
- Or a tunnel you trust (Tailscale Funnel, Cloudflare Tunnel) pointing at the phone’s `:8765/mcp`.

Then open **Phone remote**, enter the endpoint (`https://…/mcp`) and the token, press **Test connection**.

The proxy only allows public https endpoints and a fixed list of Atlas task tools (run, status, wait, answer, steer, cancel, list, device state). Wake/unlock and phone-call tools are deliberately not exposed.

## Local dev

```bash
npx vercel dev
```

## Security notes

- API key and Atlas token are saved in your browser’s localStorage, and sent to your own Vercel functions per request. Use a device you trust.
- Set `ATLAS_ACCESS_CODE`. A gateway can read forwarded task content, so use one you control.

## License

MIT

