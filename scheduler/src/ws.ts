import { WebSocketServer, WebSocket } from "ws";
import type { Server } from "node:http";
import { constantTimeEqual } from "./crypto";

export function attachWebSocket(server: Server, apiKey: string) {
  const wss = new WebSocketServer({ server, path: "/ws" });
  const clients = new Set<WebSocket>();

  wss.on("connection", (socket, request) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    const token = url.searchParams.get("token") ?? "";
    let authenticated = token.length > 0 && constantTimeEqual(token, apiKey);
    const timer = setTimeout(() => {
      if (!authenticated) socket.close(1008, "auth timeout");
    }, 5_000);

    socket.on("message", (raw) => {
      if (authenticated) return;
      let message: { type?: string; apiKey?: string };
      try {
        message = JSON.parse(raw.toString()) as { type?: string; apiKey?: string };
      } catch {
        socket.close(1008, "bad message");
        return;
      }
      if (message.type === "auth" && typeof message.apiKey === "string" && constantTimeEqual(message.apiKey, apiKey)) {
        authenticated = true;
        clearTimeout(timer);
        clients.add(socket);
        socket.send(JSON.stringify({ type: "ready" }));
      } else {
        socket.close(1008, "unauthorized");
      }
    });

    socket.on("close", () => {
      clearTimeout(timer);
      clients.delete(socket);
    });
  });

  return {
    broadcast(payload: unknown) {
      const data = JSON.stringify(payload);
      for (const client of clients) {
        if (client.readyState === WebSocket.OPEN) client.send(data);
      }
    },
    close() {
      wss.close();
    },
  };
}
