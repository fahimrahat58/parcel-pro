import Link from "next/link";
import { Search } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PublicHeader } from "@/components/layout/public-header";

export default function TrackPage() {
  return (
    <main className="min-h-screen bg-background">
      <PublicHeader />
      <div className="mx-auto w-full max-w-3xl px-6 py-12 sm:px-8">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-primary/10 p-2 text-primary">
                <Search className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <CardTitle>Track a parcel</CardTitle>
                <CardDescription>
                  Public tracking will be available once the parcel tracking API is
                  delivered.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <Alert
              variant="info"
              title="Tracking is not available yet"
              message="This build does not include parcel tracking endpoints. Customer accounts can still register and sign in, and administrators can manage users and branches."
            />
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link href="/register">Create customer account</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/login">Sign in</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
