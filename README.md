# RentalAI Frontend — Firebase Demo

Next.js frontend integrated with Firebase Authentication and Cloud Firestore. There is no FastAPI or PostgreSQL server required for this demo.

## Setup

1. In Firebase Console, create/choose your project.
2. Enable **Authentication → Email/Password**.
3. Create **Firestore Database**.
4. Register a Firebase Web App and copy its config.
5. Copy `.env.local.example` to `.env.local` and fill in the Firebase config values.
6. Add your Groq API key to `GROQ_API_KEY` in `.env.local` (server-side only). Do not use a `NEXT_PUBLIC_` prefix and never commit `.env.local`.
7. Restart the Next.js dev server after changing environment variables.
8. In Firebase Console → Firestore → Rules, publish the contents of `firestore.rules`.
9. Install and run:

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Firebase collections

- `users`: user profiles, role, saved property IDs
- `properties`: rental listings
- `requirements`: tenant search requirements
- `meetings`: viewing requests
- `bookings`: booking/meeting workflow records
- `reviews`: tenant feedback
- `payments`: simulated payment records
- `refunds`: simulated refund requests
- `complaints`: admin complaint queue (ready for records)

## Demo behaviour

- Registration and login use Firebase Authentication. Public registration allows tenant and landlord roles only.
- First authenticated session seeds six sample Karachi properties into Firestore if the properties collection is empty. For the cleanest demo, register a landlord account first so it owns the six seeded sample listings; then register a separate tenant account to test tenant actions.
- Landlords can create listings and change availability. Tenants can save listings, save search requirements, request viewings, record simulated payments and submit reviews after a booking.
- AI search accepts natural-language text and browser voice input. The server verifies the Firebase sign-in token, sends the request to Groq, and returns structured rental filters; the API key remains server-side.
- Property filtering and match ranking are deterministic and based on listing fields, owner verification/rating, budget and requested facilities. Groq does not invent listings or scores.
- If Groq is not configured, ordinary filter search remains available. The AI endpoint requires a signed-in user.
- Payment and refund actions only write demo records. They do not move money.
- Admin screen is shown only to users whose `users/{uid}` profile has `role: "admin"`. To create a demo admin, register normally, then change that user's `role` field to `admin` in the Firebase Console. Do not expose admin role selection in public registration.

## Important

The included Firestore rules are a demo starting point. Review and strengthen them before real users or sensitive information. For production, validate document relationships, role transitions, booking ownership, admin custom claims, payment flows, and rate limits. Do not store CNIC, bank credentials, or other sensitive data in this demo.

## Groq AI search

The Next.js server route at `app/api/ai-search/route.ts` uses the Groq chat-completions API and the `openai/gpt-oss-20b` model. Set `GROQ_API_KEY` in your local `.env.local` file and in your hosting provider's server environment settings. Never commit the actual key. For Vercel, add it under Project Settings → Environment Variables, then redeploy. The endpoint verifies the Firebase ID token before making a Groq request.
