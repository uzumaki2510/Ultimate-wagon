import { WorkflowItem, WorkflowStageStatus } from "@/types";
import { getStageDisplayConfig } from "@/lib/workflowConfig";

interface DefectTimelineProps {
  workflow?: WorkflowItem;
}

const STATUS_COLORS: Record<WorkflowStageStatus, string> = {
  Pending: "bg-muted",
  "In Progress": "bg-blue-500",
  Paused: "bg-amber-500",
  Delayed: "bg-red-500",
  Done: "bg-green-500",
  Skipped: "bg-slate-500",
};

const formatDate = (date?: string) =>
  date ? new Date(date).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

export function DefectTimeline({ workflow }: DefectTimelineProps) {
  return (
    <div className="space-y-4 py-4 px-2">
      <h3 className="font-semibold text-sm">Workflow Timeline</h3>
      {!workflow ? (
        <p className="text-sm text-muted-foreground">No workflow recorded for this wagon.</p>
      ) : (
        <div className="relative border-l-2 border-muted ml-4 space-y-6">
          {workflow.stages.map((stage) => {
            const { icon: Icon } = getStageDisplayConfig(stage.stageName);
            const pending = stage.status === "Pending";
            return (
              <div key={stage.stageName} className="relative pl-6">
                <div className={`absolute -left-[11px] top-1 h-5 w-5 rounded-full flex items-center justify-center ring-4 ring-background ${STATUS_COLORS[stage.status]}`}>
                  <Icon className={`w-3 h-3 ${pending ? "text-muted-foreground" : "text-white"}`} />
                </div>
                <div className={pending ? "opacity-50" : ""}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm">{stage.stageName}</span>
                    <span className="text-xs text-muted-foreground font-medium">
                      {formatDate(stage.completedAt || stage.startedAt) || stage.status}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {stage.status}{stage.staffName ? ` • By: ${stage.staffName}` : ""}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
