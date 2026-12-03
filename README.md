# Atlas AI

A single website with three things:

1. **Landing page**: introduces Atlas AI and links to the Mika APK.
2. **Agent**: a web chat agent. Bring your own key (Anthropic, OpenAI, Gemini, OpenRouter, Groq, or any OpenAI-compatible API). Keys stay in your browser and are only forwarded per request.
3. **Phone remote**: send tasks to the [Mika](https://github.com/wangzan101/Mika) Android agent from any browser, watch progress, answer questions, cancel.

Mika is an independent Apache-2.0 project by wangzan101. This repo contains none of its code; it only talks to Mika’s documented MCP endpoint.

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

Mika’s MCP server is only reachable on USB, same Wi-Fi, or a private VPN, and it refuses mobile data. Vercel can’t reach those. You need a public **https** address in front of it:

- **Mika’s self-hosted gateway** (recommended): see `companions/relay/README.md` in the Mika repo. Pair it under Mika → Settings → Advanced → Connect a computer → MCP → Remote.
- Or a tunnel you trust (Tailscale Funnel, Cloudflare Tunnel) pointing at the phone’s `:8765/mcp`.

Then open **Phone remote**, enter the endpoint (`https://…/mcp`) and the token, press **Test connection**.

The proxy only allows public https endpoints and a fixed list of Mika task tools (run, status, wait, answer, steer, cancel, list, device state). Wake/unlock and phone-call tools are deliberately not exposed.

## Local dev

```bash
npx vercel dev
```

## Security notes

- API key and Mika token are saved in your browser’s localStorage, and sent to your own Vercel functions per request. Use a device you trust.
- Set `ATLAS_ACCESS_CODE`. A gateway can read forwarded task content, so use one you control.

## License

MIT
