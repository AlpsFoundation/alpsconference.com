import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import {
  createMethodNotAllowedResponse,
  createOptionsResponse,
  handleNewsletterSubscribe,
} from "../../lib/newsletterSignup";

export const prerender = false;

export const OPTIONS: APIRoute = () => createOptionsResponse();

export const POST: APIRoute = (context) => {
  let clientAddress: string | undefined;
  try {
    clientAddress = context.clientAddress;
  } catch {
    clientAddress = undefined;
  }
  return handleNewsletterSubscribe({ request: context.request, env, clientAddress });
};

export const ALL: APIRoute = ({ request }) =>
  createMethodNotAllowedResponse(request.method);
