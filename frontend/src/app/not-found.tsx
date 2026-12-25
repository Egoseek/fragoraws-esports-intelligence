import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/kit/page-header";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <PageHeader eyebrow="404" title="This page does not exist" description="The address may be mistyped, or the page may have moved. Every section is in the menu.">
      <Button asChild size="sm">
        <Link href="/">Go to the overview</Link>
      </Button>
    </PageHeader>
  );
}
