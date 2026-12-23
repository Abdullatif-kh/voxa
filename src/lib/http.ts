import type { APIContext, APIRoute } from 'astro';
import type { z } from 'zod';
import type { SessionUser } from './auth';
import type { Text } from './tasks';

/** An error the person should read. Anything else becomes a plain "something went wrong". */
export class Problem extends Error {
  constructor(readonly status: number, readonly text: Text, readonly code = 'error') {
    super(text[0]);
  }
}

export const NOT_FOUND: Text = ['We could not find that.', 'ما لقينا اللي تدور عليه.'];

type Access = 'public' | 'signed-in' | 'doctor' | 'admin' | 'owner';

interface Options<Body extends z.ZodType> {
  access: Access;
  body?: Body;
}

type Handler<Body, User> = (args: { body: Body; user: User; context: APIContext }) => Promise<Response | object | void>;

/** Checks who is asking and what they sent, then runs the handler. Every API route goes through here. */
export function route<Body extends z.ZodType, A extends Access>(
  options: Options<Body> & { access: A },
  handler: Handler<z.infer<Body>, A extends 'public' | 'owner' ? SessionUser | null : SessionUser>,
): APIRoute {
  return async (context) => {
    const say = (text: Text) => (context.locals.lang === 'ar' ? text[1] : text[0]);
    try {
      const { user } = context.locals;
      if (options.access === 'owner') {
        if (!context.locals.owner) throw new Problem(401, ['Please sign in again.', 'سجل الدخول من جديد.'], 'signed_out');
      } else if (options.access !== 'public') {
        if (!user) throw new Problem(401, ['Please sign in again.', 'سجل الدخول من جديد.'], 'signed_out');
        if (options.access !== 'signed-in' && user.status !== 'active')
          throw new Problem(403, ['Please confirm your email first.', 'أكد بريدك الإلكتروني أولا.'], 'unverified');
        if (options.access === 'admin' && user.role !== 'admin')
          throw new Problem(403, ['Only an admin can do this.', 'هذا الإجراء للمدير فقط.'], 'not_admin');
      }
      let body: unknown;
      if (options.body) {
        const parsed = options.body.safeParse(await context.request.json().catch(() => null));
        if (!parsed.success) {
          const field = String(parsed.error.issues[0]?.path[0] ?? '');
          return Response.json({ error: say(['Please check this field.', 'تأكد من هذا الحقل.']), field, code: 'invalid' }, { status: 422 });
        }
        body = parsed.data;
      }
      const out = await handler({ body: body as z.infer<Body>, user: user as never, context });
      return out instanceof Response ? out : Response.json(out ?? { ok: true });
    } catch (error) {
      if (error instanceof Problem) return Response.json({ error: say(error.text), code: error.code }, { status: error.status });
      console.error(error);
      return Response.json({ error: say(['Something went wrong. Please try again.', 'صار خطأ. جرب مرة ثانية.']), code: 'server' }, { status: 500 });
    }
  };
}
