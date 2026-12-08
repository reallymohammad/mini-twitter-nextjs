//app\[locale]\(auth)\signup\page.tsx
import SignupForm from "@/components/auth/SignupForm";

export default function SignupPage() {
  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-12 bg-gradient-to-b from-black via-indigo-950/20 to-black">
      <SignupForm />
    </main>
  );
}
