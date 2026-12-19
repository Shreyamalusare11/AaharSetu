export default function App() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-stone-50 px-6 text-slate-900">
      <section className="w-full max-w-2xl rounded-3xl border border-stone-200 bg-white p-10 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-emerald-700">
          AaharSetu
        </p>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight">
          Food rescue and redistribution
        </h1>
        <p className="mt-4 text-lg leading-8 text-slate-600">
          The platform foundation is ready for its first product workflows.
        </p>
        <a
          className="mt-8 inline-flex rounded-full bg-emerald-700 px-5 py-3 font-medium text-white hover:bg-emerald-800"
          href="/api/health"
        >
          Check service health
        </a>
      </section>
    </main>
  );
}
