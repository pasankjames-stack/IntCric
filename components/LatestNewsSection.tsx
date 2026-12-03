import { getTopHeadlines } from "@/lib/news";
import LatestNews from "./LatestNews";

// Loads the headlines on its own, so the Live page can show the matches first
// (it's wrapped in <Suspense> on the page).
export default async function LatestNewsSection() {
  const headlines = await getTopHeadlines(3);
  return <LatestNews items={headlines} />;
}
