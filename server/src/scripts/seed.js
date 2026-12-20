/**
 * Creates (or resets) a demo account with sample applications so the app can be
 * explored straight away. Usage: npm run seed
 */
import { connectDB, disconnectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { Application } from '../models/Application.js';
import { User } from '../models/User.js';

export const DEMO_USER = { name: 'Demo User', email: 'demo@jobtrail.dev', password: 'Demo@12345' };

const DAY_MS = 24 * 60 * 60 * 1000;
const today = new Date();
const utcToday = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
const daysFromToday = (n) => new Date(utcToday + n * DAY_MS);

const samples = [
  { company: 'Frigga Cloud Labs', role: 'Software Developer Intern', status: 'interviewing', location: 'Remote', workMode: 'remote', appliedOn: -10, followUpOn: 2, jobUrl: 'https://example.com/jobs/frigga-intern', notes: 'Technical task: build a MERN app. Prepare to explain architecture decisions.' },
  { company: 'Northwind Analytics', role: 'Frontend Engineer Intern', status: 'applied', location: 'Bengaluru', workMode: 'hybrid', appliedOn: -6, followUpOn: 1 },
  { company: 'Blue Harbor Tech', role: 'Backend Developer (Node.js)', status: 'applied', location: 'Pune', workMode: 'onsite', appliedOn: -14, followUpOn: -2, notes: 'No reply yet, send a polite follow-up email.' },
  { company: 'Acme Robotics', role: 'Full Stack Intern', status: 'offer', location: 'Ahmedabad', workMode: 'onsite', appliedOn: -30, notes: 'Offer received. Decision due by end of month.' },
  { company: 'Pixel Forge', role: 'React Developer', status: 'rejected', location: 'Remote', workMode: 'remote', appliedOn: -25 },
  { company: 'Cloudline', role: 'DevOps Intern', status: 'wishlist', location: 'Hyderabad', workMode: 'hybrid', followUpOn: 5, jobUrl: 'https://example.com/careers/devops-intern' },
  { company: 'Green Ledger', role: 'MERN Stack Developer', status: 'interviewing', location: 'Mumbai', workMode: 'hybrid', appliedOn: -8, followUpOn: 4, notes: 'Round 2: system design discussion.' },
  { company: 'Orbit Labs', role: 'Junior Software Engineer', status: 'withdrawn', location: 'Chennai', workMode: 'onsite', appliedOn: -40 },
  { company: 'Datanest', role: 'Software Engineer Intern', status: 'applied', location: 'Remote', workMode: 'remote', appliedOn: -3 },
  { company: 'Skyward Systems', role: 'Web Developer Intern', status: 'wishlist', location: 'Gurugram', workMode: 'onsite' },
  { company: 'Lumen Health', role: 'Node.js Intern', status: 'rejected', location: 'Bengaluru', workMode: 'hybrid', appliedOn: -20 },
  { company: 'Quantum Retail', role: 'Associate Developer', status: 'applied', location: 'Noida', workMode: 'onsite', appliedOn: -1, followUpOn: 6 },
];

async function seed() {
  await connectDB(env.mongoUri);

  const existing = await User.findOne({ email: DEMO_USER.email });
  if (existing) {
    await Application.deleteMany({ owner: existing._id });
    await existing.deleteOne();
  }

  // The demo account is created already verified so it can log in straight away.
  const user = await User.create({ ...DEMO_USER, isVerified: true });
  for (const sample of samples) {
    const { appliedOn, followUpOn, ...fields } = sample;
    await Application.create({
      ...fields,
      owner: user._id,
      appliedOn: appliedOn === undefined ? null : daysFromToday(appliedOn),
      followUpOn: followUpOn === undefined ? null : daysFromToday(followUpOn),
    });
  }

  console.log(`Seeded ${samples.length} applications for ${DEMO_USER.email} (password: ${DEMO_USER.password})`);
}

seed()
  .catch((err) => {
    console.error('Seeding failed:', err.message);
    process.exitCode = 1;
  })
  .finally(disconnectDB);
