import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-16 text-center">
      <p className="mb-4 text-lg">Not found.</p>
      <Link href="/" className="text-emerald-400">
        Back to live scores
      </Link>
    </div>
  );
}
