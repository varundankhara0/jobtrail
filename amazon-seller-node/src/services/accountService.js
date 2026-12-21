import bcrypt from 'bcrypt';
import { env } from '../config/env.js';
import { db } from '../store/index.js';

const ROUNDS = 10;
// Compared when the email is unknown, so both failures take the same time.
const dummyHash = bcrypt.hashSync('no-such-account', ROUNDS);

export const buildSeller = async () => ({
  name: env.seller.name,
  email: env.seller.email,
  passwordHash: await bcrypt.hash(env.seller.password, ROUNDS),
});

/** Keeps exactly one account, matching the SELLER_* values in .env. */
export async function ensureSeller() {
  const user = await db.users.findOne({ email: env.seller.email });
  const current = user && (await bcrypt.compare(env.seller.password, user.passwordHash));
  if (current && user.name === env.seller.name && (await db.users.count()) === 1) return;
  await db.users.deleteMany({});
  await db.users.create(await buildSeller());
  console.log(`[auth] Seller account ready: ${env.seller.email}`);
}

export async function checkLogin(email, password) {
  const user = await db.users.findOne({ email: email.toLowerCase() });
  const matches = await bcrypt.compare(password, user?.passwordHash ?? dummyHash);
  return user && matches ? user : null;
}
