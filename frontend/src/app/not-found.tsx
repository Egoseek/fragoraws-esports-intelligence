import type { Metadata } from "next";
import Link from "next/link";
import { TitleBoard } from "@/components/kit/board";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <TitleBoard title="Page not found">
      <p>This page does not exist. The address may be mistyped, or the page may have moved. Every section is in the menu.</p>
      <div>
        <Button asChild>
          <Link href="/">Go to the overview</Link>
        </Button>
      </div>
    </TitleBoard>
  );
}
