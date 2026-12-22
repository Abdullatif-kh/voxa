import { sendCode } from '~/lib/codes';
import { route } from '~/lib/http';

/** Sends a new verification code to the person who is signed in. */
export const POST = route({ access: 'signed-in' }, ({ user, context }) => sendCode(user, 'verify', context.locals.lang));
