import "server-only";
import { NextResponse } from "next/server";
import { assertSession, UnauthorizedError } from "./session";

/** Wraps a route handler: requires a session and turns unexpected errors into a plain 500 without details. */
export function withSession<A extends unknown[]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      await assertSession();
    } catch (e) {
      if (e instanceof UnauthorizedError) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
      throw e;
    }
    try {
      return await handler(...args);
    } catch {
      // No request content is logged.
      console.error("[api] handler failed");
      return NextResponse.json({ error: "server" }, { status: 500 });
    }
  };
}

export function badRequest(error = "bad_request") {
  return NextResponse.json({ error }, { status: 400 });
}
