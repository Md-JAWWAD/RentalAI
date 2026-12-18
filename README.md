# RentalAI Frontend — Firebase Demo

Next.js frontend integrated with Firebase Authentication and Cloud Firestore. There is no FastAPI or PostgreSQL server required for this demo.

## Setup

1. In Firebase Console, create/choose your project.
2. Enable **Authentication → Email/Password**.
3. Create **Firestore Database**.
4. Register a Firebase Web App and copy its config.
5. Copy `.env.local.example` to `.env.local` and fill in the Firebase config values.
6. In Firebase Console → Firestore → Rules, publish the contents of `firestore.rules`.
7. Install and run:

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
- The AI-style match score is local rule-based ranking; it is not a trained model.
- Payment and refund actions only write demo records. They do not move money.
- Admin screen is shown only to users whose `users/{uid}` profile has `role: "admin"`. To create a demo admin, register normally, then change that user's `role` field to `admin` in the Firebase Console. Do not expose admin role selection in public registration.

## Important

The included Firestore rules are a demo starting point. Review and strengthen them before real users or sensitive information. For production, validate document relationships, role transitions, booking ownership, admin custom claims, payment flows, and rate limits. Do not store CNIC, bank credentials, or other sensitive data in this demo.
