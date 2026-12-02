export default function ErrorNote({ message }: { message: string }) {
  return (
    <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-800">
      Couldn&apos;t load the latest data: {message}
    </div>
  );
}
