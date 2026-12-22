import { toast } from "@/hooks/use-toast";

let tail: Promise<unknown> = Promise.resolve();

/**
 * Runs server writes one at a time, in order (a wagon must exist before it is
 * updated), and tells the user when one fails instead of losing it silently.
 */
export function enqueueSave(what: string, save: () => Promise<unknown>): Promise<boolean> {
  const run = tail.then(async () => {
    try {
      await save();
      return true;
    } catch (error: any) {
      console.error(`Failed to save ${what}`, error);
      const data = error?.response?.data;
      toast({
        title: `Could not save ${what}`,
        description: [data?.message || "Server unreachable.", ...(data?.errors || [])].join(" ") + " Reload to see the last saved data.",
        variant: "destructive",
      });
      return false;
    }
  });
  tail = run;
  return run;
}
