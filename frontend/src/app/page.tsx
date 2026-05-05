import Link from "next/link";

export default function Home() {
  return (
    <section className="flex flex-1 items-center justify-center px-6 py-16">
      <div className="w-full max-w-2xl text-center">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Train better. Sell more.
        </h1>
        <p className="mx-auto mt-3 max-w-md text-base text-moto-gray-500">
          Modules, quizzes, and a WhatsApp assistant for the floor — built on the
          Motorola product knowledge base.
        </p>
        <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
          <Link
            href="/login"
            className="inline-flex h-11 w-full max-w-xs items-center justify-center rounded-md bg-moto-blue px-6 text-sm font-medium text-white transition-opacity hover:opacity-90 sm:w-auto"
          >
            Sign in
          </Link>
          <Link
            href="/login?role=admin"
            className="inline-flex h-11 w-full max-w-xs items-center justify-center rounded-md border border-moto-gray-100 bg-white px-6 text-sm font-medium text-moto-black transition-colors hover:bg-moto-gray-50 sm:w-auto"
          >
            Admin sign in
          </Link>
        </div>
      </div>
    </section>
  );
}
