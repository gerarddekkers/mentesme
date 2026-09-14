import express from "express";

type Methode = "get" | "post" | "put" | "patch" | "delete" | "use";

/**
 * Express 4 vangt fouten uit een `async`-handler niet op: één mislukte query zou
 * dan als "unhandled rejection" het hele proces neerhalen — en daarmee ook de
 * open verbinding met de computer thuis. Deze router geeft zulke fouten netjes
 * door aan de foutafhandeling, zodat de aanroeper een 500 krijgt en de server
 * blijft draaien.
 */
export function asyncRouter(): express.Router {
  const router = express.Router();
  const methoden: Methode[] = ["get", "post", "put", "patch", "delete", "use"];

  for (const methode of methoden) {
    const origineel = (router as any)[methode].bind(router);
    (router as any)[methode] = (...args: any[]) =>
      origineel(
        ...args.map((arg) =>
          // Foutafhandelaars (vier argumenten) laten we met rust.
          typeof arg === "function" && arg.length <= 3
            ? (req: any, res: any, next: any) => Promise.resolve(arg(req, res, next)).catch(next)
            : arg
        )
      );
  }
  return router;
}
