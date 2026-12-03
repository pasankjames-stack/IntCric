import { getNews } from "@/lib/news";
import PageHeader from "@/components/PageHeader";
import NewsList from "@/components/NewsList";
import ErrorNote from "@/components/ErrorNote";

// Served as a ready-made page and rebuilt in the background at most every 300s
// (only when someone visits). News data is cached separately in lib/, so this
// doesn't add any CricketData requests.
export const revalidate = 300;

export default async function NewsPage() {
  const { data, demo, error } = await getNews();
  return (
    <>
      <PageHeader title="News" subtitle="Tests, ODIs and first-class" demo={demo} />
      {error && <ErrorNote message={error} />}
      <NewsList items={data} />
    </>
  );
}
