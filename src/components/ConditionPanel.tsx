import React, { useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { useIsMobile } from "@/hooks/use-mobile";
import { WagonRepair, DEFECT_LIBRARY } from "@/lib/wagonData";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DefectTimeline } from "./DefectTimeline";
import { DocumentManager } from "./documents/DocumentManager";
import { useAppStore } from "@/store/useAppStore";
import { Search, Calendar, User, FileText, AlertOctagon } from "lucide-react";

interface ConditionPanelProps {
  wagon: WagonRepair;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defects: string[];
  severityInfo: { level: string, color: string, text: string, bg: string, icon: any };
}

export function ConditionPanel({ wagon, open, onOpenChange, defects, severityInfo }: ConditionPanelProps) {
  const isMobile = useIsMobile();
  const [searchQuery, setSearchQuery] = useState("");
  const workflow = useAppStore((s) => s.workflows.find((wf) => wf.wagonId === wagon.id));
  const memos = useAppStore((s) => s.memos);
  const memoNumbers = memos.filter((m) => m.entries.some((e) => e.wagonId === wagon.id)).map((m) => m.memoNo).join(", ");
  const assignedTo = workflow?.stages.find((st) => st.stageName === workflow.currentStage)?.staffName;
  const isFit = wagon.status === "completed" || wagon.status === "fit";
  const [activeTab, setActiveTab] = useState("overview");

  const total = defects.length;
  const repaired = isFit ? total : 0;
  const pending = total - repaired;

  const groupedDefects = React.useMemo(() => {
    const groups: Record<string, string[]> = {};
    const others: string[] = [];
    
    if (defects.length === 0 && wagon.comments) {
      others.push(wagon.comments);
    } else {
      defects.forEach(defect => {
        let found = false;
        for (const g of DEFECT_LIBRARY) {
          if (g.defects.some(d => d.name === defect)) {
            if (!groups[g.groupName]) groups[g.groupName] = [];
            groups[g.groupName].push(defect);
            found = true;
            break;
          }
        }
        if (!found) others.push(defect);
      });
    }

    if (others.length > 0) {
      groups["Other / Remarks"] = others;
    }
    return groups;
  }, [defects, wagon.comments]);

  const getSeverityInfoForDefect = (defectName: string) => {
    for (const group of DEFECT_LIBRARY) {
      const def = group.defects.find(d => d.name === defectName);
      if (def) {
        if (def.severity === "Safety Critical") return { level: "Critical", color: "bg-red-100 text-red-800 border-red-300 dark:bg-red-900/30 dark:text-red-400" };
        if (def.severity === "Urgent") return { level: "Major", color: "bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-900/30 dark:text-orange-400" };
      }
    }
    return { level: "Minor", color: "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-900/30 dark:text-blue-400" };
  };

  const defectStatus = isFit ? "Completed" : "Pending";
  const defectStatusColor = defectStatus === "Completed" ? "text-green-600 bg-green-100" : "text-amber-600 bg-amber-100";

  // Plain JSX, not a nested component: that would remount (and drop input focus) on each render
  const content = (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="p-4 md:p-6 border-b shrink-0 bg-secondary/20">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-2xl font-bold font-mono text-primary flex items-center gap-2">
              {wagon.wagonNumber}
              <Badge variant="outline" className={`ml-2 uppercase ${severityInfo.text} ${severityInfo.bg} ${severityInfo.color}`}>
                {severityInfo.level}
              </Badge>
            </h2>
            <div className="text-sm text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 mt-2 font-medium">
              <span>{wagon.details.typeName} ({wagon.details.category})</span>
              <span>•</span>
              <span>{wagon.details.railwayName}</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div className="p-2 rounded-md bg-background border flex flex-col gap-1">
            <span className="text-muted-foreground flex items-center gap-1"><Calendar className="w-3 h-3" /> Arrival Date</span>
            <span className="font-semibold">{wagon.arrivalDate ? new Date(wagon.arrivalDate).toLocaleDateString() : 'N/A'}</span>
          </div>
          <div className="p-2 rounded-md bg-background border flex flex-col gap-1">
            <span className="text-muted-foreground flex items-center gap-1"><User className="w-3 h-3" /> Assigned Employee</span>
            <span className="font-semibold">{assignedTo || "Not assigned"}</span>
          </div>
          <div className="p-2 rounded-md bg-background border flex flex-col gap-1">
            <span className="text-muted-foreground flex items-center gap-1"><FileText className="w-3 h-3" /> Memo Number</span>
            <span className="font-semibold font-mono">{memoNumbers || "None"}</span>
          </div>
          <div className="p-2 rounded-md bg-background border flex flex-col gap-1">
            <span className="text-muted-foreground flex items-center gap-1"><AlertOctagon className="w-3 h-3" /> Current Status</span>
            <span className="font-semibold">{wagon.status === 'in-repair' ? 'Under Repair' : wagon.status === 'sick' ? 'Sick Line' : isFit ? 'Fit Ready' : 'Arrived / Inspection'}</span>
          </div>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="flex flex-col flex-1 overflow-hidden">
        <div className="px-4 md:px-6 pt-2 border-b shrink-0">
          <TabsList className="w-full justify-start h-auto p-0 bg-transparent gap-6">
            <TabsTrigger value="overview" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none px-0 py-2 font-semibold">
              Overview
            </TabsTrigger>
            <TabsTrigger value="defects" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none px-0 py-2 font-semibold">
              Condition Details ({defects.length})
            </TabsTrigger>
            <TabsTrigger value="media" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none px-0 py-2 font-semibold">
              Media & Docs
            </TabsTrigger>
          </TabsList>
        </div>

        <ScrollArea className="flex-1 p-4 md:p-6 bg-slate-50/50 dark:bg-slate-900/20">
          <TabsContent value="overview" className="m-0 space-y-6 animate-in fade-in-50 duration-300">
            {/* KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="bg-card border rounded-lg p-3 shadow-sm flex flex-col justify-between">
                <span className="text-xs text-muted-foreground font-semibold">Total Defects</span>
                <span className="text-2xl font-bold mt-1">{total}</span>
              </div>
              <div className="bg-red-50 dark:bg-red-950/30 border border-red-100 dark:border-red-900 rounded-lg p-3 shadow-sm flex flex-col justify-between">
                <span className="text-xs text-red-600 dark:text-red-400 font-semibold">Critical</span>
                <span className="text-2xl font-bold text-red-700 dark:text-red-300">
                  {defects.filter(d => getSeverityInfoForDefect(d).level === "Critical").length}
                </span>
              </div>
              <div className="bg-orange-50 dark:bg-orange-950/30 border border-orange-100 dark:border-orange-900 rounded-lg p-3 shadow-sm flex flex-col justify-between">
                <span className="text-xs text-orange-600 dark:text-orange-400 font-semibold">Major</span>
                <span className="text-2xl font-bold text-orange-700 dark:text-orange-300">
                  {defects.filter(d => getSeverityInfoForDefect(d).level === "Major").length}
                </span>
              </div>
              <div className="bg-green-50 dark:bg-green-950/30 border border-green-100 dark:border-green-900 rounded-lg p-3 shadow-sm flex flex-col justify-between">
                <span className="text-xs text-green-600 dark:text-green-400 font-semibold">Resolved</span>
                <span className="text-2xl font-bold text-green-700 dark:text-green-300">{repaired}</span>
              </div>
            </div>

            <div className="bg-card border rounded-lg p-4 shadow-sm">
              <h3 className="text-sm font-semibold mb-3 flex items-center justify-between">
                <span>Repair Progress</span>
              </h3>
              <div className="w-full bg-secondary h-2.5 rounded-full overflow-hidden">
                <div 
                  className="bg-primary h-full transition-all" 
                  style={{ width: `${total > 0 ? (repaired / total) * 100 : 0}%` }}
                />
              </div>
              <div className="flex justify-between text-xs mt-2 font-medium">
                <span className="text-muted-foreground">{repaired} Repaired</span>
                <span className="text-primary">{pending} Pending</span>
              </div>
            </div>

            <div className="bg-card border rounded-lg p-4 shadow-sm">
              <DefectTimeline workflow={workflow} />
            </div>
          </TabsContent>

          <TabsContent value="defects" className="m-0 space-y-6 animate-in fade-in-50 duration-300">
            <div className="flex gap-2 relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input 
                placeholder="Search defects..." 
                className="pl-9 h-9"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
            </div>

            <div className="space-y-6">
              {Object.entries(groupedDefects).map(([groupName, groupDefects]) => {
                const filtered = groupDefects.filter(d => d.toLowerCase().includes(searchQuery.toLowerCase()));
                if (filtered.length === 0) return null;

                return (
                  <div key={groupName} className="space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2 border-b pb-1">
                      {groupName}
                      <Badge variant="secondary" className="text-[10px] py-0 px-1.5">{filtered.length}</Badge>
                    </h3>
                    
                    <div className="grid gap-3">
                      {filtered.map((defect, i) => {
                        const sev = getSeverityInfoForDefect(defect);
                        return (
                          <div key={i} className="bg-card border rounded-lg p-3.5 shadow-sm hover:border-primary/30 transition-colors">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <h4 className="font-semibold text-sm flex items-center gap-2">
                                  {defect}
                                </h4>
                                <div className="flex flex-wrap gap-2 mt-2">
                                  <Badge variant="outline" className={`text-[10px] font-bold ${sev.color}`}>
                                    {sev.level}
                                  </Badge>
                                  <Badge variant="outline" className={`text-[10px] font-bold ${defectStatusColor} border-transparent`}>
                                    {defectStatus}
                                  </Badge>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {Object.keys(groupedDefects).length === 0 && (
                <div className="text-center py-10 text-muted-foreground text-sm">
                  No defects found.
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent value="media" className="m-0 space-y-6 animate-in fade-in-50 duration-300">
            <DocumentManager wagonId={wagon.id} />
          </TabsContent>
        </ScrollArea>
      </Tabs>
    </div>
  );

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent className="h-[90vh] max-h-[90vh] p-0 flex flex-col">
          <DrawerHeader className="sr-only">
            <DrawerTitle>Condition Panel for {wagon.wagonNumber}</DrawerTitle>
          </DrawerHeader>
          {content}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-[100vw] sm:max-w-[600px] md:max-w-[700px] p-0 flex flex-col gap-0 border-l-0 sm:border-l shadow-2xl">
        <SheetHeader className="sr-only">
          <SheetTitle>Condition Panel for {wagon.wagonNumber}</SheetTitle>
        </SheetHeader>
        {content}
      </SheetContent>
    </Sheet>
  );
}
