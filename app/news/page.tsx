import { getNews } from "@/lib/news";
import PageHeader from "@/components/PageHeader";
import NewsList from "@/components/NewsList";
import ErrorNote from "@/components/ErrorNote";

export const dynamic = "force-dynamic";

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
