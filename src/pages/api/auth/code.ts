import { sendCode } from '~/lib/codes';
import { contactOf } from '~/lib/contact';
import { route } from '~/lib/http';

/** Sends a new verification code to the person who is signed in. */
export const POST = route({ access: 'signed-in' }, async ({ user, context }) => sendCode({ id: user.id, ...(await contactOf(user.id)) }, 'verify', context.locals.lang));
