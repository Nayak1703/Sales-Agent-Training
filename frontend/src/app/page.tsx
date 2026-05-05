import Link from "next/link";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-16">
      <main className="w-full max-w-2xl text-center">
        <div className="mx-auto mb-6 inline-flex h-12 w-12 items-center justify-center rounded-full bg-moto-batwing text-white font-semibold">
          M
        </div>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Motorola Sales Training
        </h1>
        <p className="mt-3 text-base text-moto-gray-500">
          Training modules, quizzes, and a WhatsApp assistant for the floor.
        </p>
        <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
          <Link
            href="/login"
            className="inline-flex h-11 items-center justify-center rounded-md bg-moto-blue px-6 text-sm font-medium text-white transition-colors hover:opacity-90"
          >
            Sign in
          </Link>
        </div>
      </main>
    </div>
  );
}
