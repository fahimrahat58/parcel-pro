import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

const AUDIENCE_COPY = {
  customer: {
    title: "Your parcels will appear here",
    description:
      "Parcel booking and listing endpoints are not available in the current backend. When they are delivered, this screen will show your parcels with their status, destination, and tracking details.",
    cardTitle: "Parcel list",
    cardDescription: "Parcels you created or own will appear here.",
  },
  operator: {
    title: "Branch parcels will appear here",
    description:
      "Branch parcel operations require parcel endpoints that are not available in the current backend. When they are delivered, this screen will support branch-scoped parcel handling.",
    cardTitle: "Branch parcel queue",
    cardDescription: "Parcels assigned to your branch will appear here.",
  },
  admin: {
    title: "Parcel oversight will appear here",
    description:
      "Platform-wide parcel management requires parcel endpoints that are not available in the current backend. When they are delivered, this screen will support administrative parcel oversight.",
    cardTitle: "Parcel oversight",
    cardDescription: "All parcels across branches will appear here.",
  },
} as const;

export function ParcelUnavailable({
  audience,
}: {
  audience: keyof typeof AUDIENCE_COPY;
}) {
  const copy = AUDIENCE_COPY[audience];
  return (
    <div className="space-y-6">
      <Alert
        variant="info"
        title="Parcel API not available yet"
        message="The parcel booking, listing, and tracking backend endpoints are not implemented in the current server. This page is ready for integration once the parcel API is delivered."
      />
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div>
            <CardTitle>{copy.cardTitle}</CardTitle>
            <CardDescription>{copy.cardDescription}</CardDescription>
          </div>
          <span className="inline-flex shrink-0 items-center rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
            Awaiting backend
          </span>
        </CardHeader>
        <CardContent>
          <EmptyState
            title={copy.title}
            description={copy.description}
            action={
              <Button asChild variant="outline">
                <Link href="/track">Track by parcel ID</Link>
              </Button>
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
