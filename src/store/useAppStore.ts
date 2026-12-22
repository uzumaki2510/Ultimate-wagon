import { create } from "zustand";
import { newObjectId } from "@/lib/objectId";
import { enqueueSave } from "@/lib/saveQueue";
import { toast } from "@/hooks/use-toast";
import {
  AuditEvent, Employee, Rake, UnitMemo, Wagon, WorkflowItem, WorkflowStageRecord, WorkflowActionHistory,
  FitConfirmation, InspectionChecklist, WagonDocument
} from "@/types";
import { getWorkflowTemplate } from "@/lib/workflowConfig";
import { wagonApi } from "@/api/wagons";
import { memoApi } from "@/api/memos";
import { workflowApi } from "@/api/workflows";
import { rakeApi } from "@/api/rakes";
import { auditApi } from "@/api/audit";
import { notificationApi } from "@/api/notifications";
import { masterDataApi, MasterDataRecord } from "@/api/masterData";

export interface AppNotification {
  _id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

interface AppState {
  initializeStore: () => Promise<void>;
  wagons: Wagon[];
  rakes: Rake[];
  memos: UnitMemo[];
  workflows: WorkflowItem[];
  employees: Employee[];
  audit: AuditEvent[];
  seeded: boolean;
  documents: WagonDocument[];
  masterData: MasterDataRecord[];
  
  notifications: AppNotification[];
  unreadCount: number;
  fetchNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;

  isAdmin: boolean;
  toggleAdmin: (v?: boolean) => void;

  log: (e: any) => void;

  // wagons
  addWagon: (wagon: Omit<Wagon, "id">) => Wagon;
  updateWagon: (id: string, patch: Partial<Wagon>, actorName?: string) => void;
  removeWagon: (id: string) => void;

  // rakes
  addRake: (r: Omit<Rake, "id" | "createdAt" | "wagonIds"> & { wagonIds?: string[] }) => Rake;
  updateRake: (id: string, patch: Partial<Rake>) => void;
  removeRake: (id: string) => void;
  addWagonToRake: (rakeId: string, wagonId: string) => void;
  markDefective: (wagonId: string) => void;

  // memos
  addMemo: (m: Omit<UnitMemo, "id" | "createdAt">) => UnitMemo;
  updateMemo: (id: string, patch: Partial<UnitMemo>) => void;
  removeMemo: (id: string) => void;
  archiveMemo: (id: string) => void;
  approveMemo: (id: string, role: string, name: string, designation: string, signature: string, status: "Approved" | "Rejected") => void;

  // workflows
  upsertWorkflowForWagon: (wagonId: string, memoId?: string) => void;
  advanceWorkflow: (id: string, toStage: string) => void;
  startStage: (id: string, stageName: string, staffName?: string) => void;
  pauseStage: (id: string, stageName: string, staffName: string, reason?: string) => void;
  resumeStage: (id: string, stageName: string, staffName: string) => void;
  markStageDone: (id: string, stageName: string, staffName: string, inspectorName: string, remarks: string) => void;
  markWagonFit: (wagonId: string, fitConfirmation?: FitConfirmation) => { success: boolean; error?: string };
  updateInspectionChecklist: (wagonId: string, patch: Partial<InspectionChecklist>) => void;
  undoLastWorkflowAction: (wagonId: string, reason?: string) => { success: boolean; error?: string };
  debugWorkflow: (wagonId: string) => void;

  // employees
  addEmployee: (e: Omit<Employee, "id">) => Employee;
  updateEmployee: (id: string, patch: Partial<Employee>) => void;
  removeEmployee: (id: string) => void;

  // documents
  addDocumentMeta: (doc: WagonDocument) => void;
  removeDocumentMeta: (id: string) => void;
  getWagonDocuments: (wagonId: string) => WagonDocument[];

  // master data
  fetchMasterData: () => Promise<void>;
  addMasterData: (data: Omit<MasterDataRecord, "_id" | "isActive">) => Promise<void>;
  updateMasterData: (id: string, patch: Partial<MasterDataRecord>) => Promise<void>;
  deleteMasterData: (id: string) => Promise<void>;
}

// Server records use _id; the UI uses id.
const withId = (r: any) => ({ ...r, id: r._id || r.id });
const toServer = ({ id, _id, __v, createdAt, updatedAt, ...rest }: any) => rest;

const pendingWorkflowSaves = new Set<string>();

/** Queues a save of the workflow's latest state; repeated calls are merged. */
function saveWorkflow(id: string) {
  if (pendingWorkflowSaves.has(id)) return;
  pendingWorkflowSaves.add(id);
  enqueueSave("workflow", async () => {
    pendingWorkflowSaves.delete(id);
    const wf = useAppStore.getState().workflows.find((w) => w.id === id);
    if (wf) await workflowApi.updateWorkflow(id, toServer(wf));
  });
}

function saveWagonStatus(wagonId: string) {
  const status = useAppStore.getState().wagons.find((w) => w.id === wagonId)?.status;
  if (status) enqueueSave("wagon status", () => wagonApi.updateWagon(wagonId, { status }));
}

export const useAppStore = create<AppState>()(
  (set, get) => ({
      wagons: [], rakes: [], memos: [], workflows: [], employees: [], audit: [], seeded: false,
      documents: [],
      masterData: [],
      notifications: [], unreadCount: 0,
      isAdmin: true,
      toggleAdmin: (v) => set((s) => ({ isAdmin: v ?? !s.isAdmin })),

      initializeStore: async () => {
        const failed: string[] = [];
        const load = (name: string, request: Promise<any>) =>
          request.then((res) => (res.data || []).map(withId)).catch((err) => {
            console.error(`Failed to load ${name}`, err);
            failed.push(name);
            return null; // keep what is already on screen
          });

        const [wagons, memos, workflows, rakes] = await Promise.all([
          load("wagons", wagonApi.getWagons()),
          load("memos", memoApi.getMemos()),
          load("workflows", workflowApi.getWorkflows()),
          load("rakes", rakeApi.getRakes()),
        ]);

        const wagonIds = wagons && new Set(wagons.map((w: any) => w.id));
        set((s) => ({
          wagons: wagons ?? s.wagons,
          memos: memos?.map((m: any) => ({ ...m, entries: (m.entries || []).map(withId), approvals: m.approvals || [] })) ?? s.memos,
          // Workflows of deleted wagons stay on the server so a restore brings them back.
          workflows: workflows?.filter((wf: any) => !wagonIds || wagonIds.has(wf.wagonId)) ?? s.workflows,
          rakes: rakes ?? s.rakes,
        }));
        if (failed.length > 0) {
          toast({ title: "Some data could not be loaded", description: `Failed: ${failed.join(", ")}. Please reload.`, variant: "destructive" });
        }
        get().fetchNotifications();
        get().fetchMasterData();
      },

      fetchNotifications: async () => {
        try {
          const res = await notificationApi.getNotifications();
          set({ 
            notifications: res.data?.data?.notifications || [],
            unreadCount: res.data?.data?.unreadCount || 0
          });
        } catch (error) {
          console.error("Failed to fetch notifications", error);
        }
      },

      markNotificationRead: async (id) => {
        try {
          await notificationApi.markAsRead(id);
          set(s => ({
            notifications: s.notifications.map(n => n._id === id ? { ...n, isRead: true } : n),
            unreadCount: Math.max(0, s.unreadCount - 1)
          }));
        } catch (error) {
          console.error("Failed to mark notification read", error);
        }
      },

      markAllNotificationsRead: async () => {
        try {
          await notificationApi.markAllAsRead();
          set(s => ({
            notifications: s.notifications.map(n => ({ ...n, isRead: true })),
            unreadCount: 0
          }));
        } catch (error) {
          console.error("Failed to mark all notifications read", error);
        }
      },

      addWagon: (w) => {
        let initialStatus = w.status;
        const hasDefect = w.defect || (w.repairTasks && w.repairTasks.length > 0);
        if (hasDefect || ["Issue Marked", "Sick Line", "Cut Off", "Sick"].includes(w.status)) {
          initialStatus = "SICK_LINE" as any;
        } else if (!["ARRIVED", "INSPECTION_PENDING", "INSPECTION_COMPLETE", "SICK_LINE", "REPAIR_IN_PROGRESS", "REPAIR_COMPLETE", "FIT_CERTIFICATE_PENDING", "FIT_READY", "RELEASED"].includes(w.status)) {
          initialStatus = "ARRIVED" as any;
        }

        const wagon: Wagon = { updatedAt: new Date().toISOString(), ...w, id: newObjectId(), status: initialStatus };
        set((s) => ({ wagons: [...s.wagons, wagon] }));
        enqueueSave(`wagon ${wagon.wagonNo}`, () =>
          wagonApi.createWagon({ ...toServer(wagon), _id: wagon.id } as any)
        );
        get().log({ actor: "user", action: "Wagon added", wagonId: wagon.id, details: wagon.wagonNo });
        // Auto-create workflow for all wagons
        get().upsertWorkflowForWagon(wagon.id);
        
        // Auto-start first stage
        const wf = get().workflows.find(wfItem => wfItem.wagonId === wagon.id);
        if (wf && wf.stages.length > 0) {
          get().startStage(wf.id, wf.stages[0].stageName, "System");
        }
        
        return wagon;
      },
      updateWagon: (id, patch, actorName) => {
        set((s) => ({ wagons: s.wagons.map((w) => (w.id === id ? { ...w, ...patch, updatedAt: new Date().toISOString() } : w)) }));
        enqueueSave("wagon", () => wagonApi.updateWagon(id, toServer(patch)));
        const actionDetails = patch.repairTypes ? `Repair types: ${patch.repairTypes.join(", ")}` : JSON.stringify(patch);
        get().log({ actor: actorName || "user", action: patch.repairTypes ? "Repair Types Updated" : "Wagon updated", wagonId: id, details: actionDetails });

        // INTERCONNECT: If marked Fit from Register, complete workflow
        if (patch.status === "FIT_READY") {
          const wf = get().workflows.find(w => w.wagonId === id);
          if (wf) {
            set((s) => ({
              workflows: s.workflows.map(w => w.id === wf.id ? {
                ...w,
                stages: w.stages.map(st => st.status !== "Done" ? { ...st, status: "Done", completedAt: new Date().toISOString() } : st),
                updatedAt: new Date().toISOString()
              } : w)
            }));
            saveWorkflow(wf.id);
          }
        }

        // INTERCONNECT: If undone Fit, revert the last workflow stage
        if (patch.status === "SICK_LINE" || patch.status === "REPAIR_IN_PROGRESS") {
          const wf = get().workflows.find(w => w.wagonId === id);
          if (wf) {
            const allDone = wf.stages.every(st => st.status === "Done");
            if (allDone && wf.stages.length > 0) {
              set((s) => ({
                workflows: s.workflows.map(w => w.id === wf.id ? {
                  ...w,
                  stages: w.stages.map((st, i) => i === w.stages.length - 1 ? { ...st, status: "In Progress", completedAt: undefined } : st),
                  updatedAt: new Date().toISOString()
                } : w)
              }));
              saveWorkflow(wf.id);
            }
          }
        }
      },
      removeWagon: (id) => {
        set((s) => ({ 
          wagons: s.wagons.filter((w) => w.id !== id),
          workflows: s.workflows.filter((w) => w.wagonId !== id)
        }));
        enqueueSave("wagon deletion", () => wagonApi.deleteWagon(id));
      },

      addRake: (r) => {
        const rake: Rake = { ...r, id: newObjectId(), createdAt: new Date().toISOString(), wagonIds: r.wagonIds ?? [] };
        set((s) => ({ rakes: [...s.rakes, rake] }));
        enqueueSave(`rake ${rake.rakeId}`, () => rakeApi.createRake({ ...toServer(rake), _id: rake.id } as any));
        get().log({ actor: "user", action: "Rake created", details: rake.rakeId });
        return rake;
      },
      updateRake: (id, patch) => {
        set((s) => ({ rakes: s.rakes.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
        enqueueSave("rake", () => rakeApi.updateRake(id, toServer(patch)));
      },
      removeRake: (id) => {
        set((s) => ({ rakes: s.rakes.filter((r) => r.id !== id) }));
        enqueueSave("rake deletion", () => rakeApi.deleteRake(id));
      },
      addWagonToRake: (rakeId, wagonId) => {
        set((s) => ({
          rakes: s.rakes.map((r) => r.id === rakeId ? { ...r, wagonIds: Array.from(new Set([...r.wagonIds, wagonId])) } : r),
          wagons: s.wagons.map((w) => w.id === wagonId ? { ...w, rakeId } : w),
        }));
        const wagonIds = get().rakes.find((r) => r.id === rakeId)?.wagonIds;
        enqueueSave("rake", () => rakeApi.updateRake(rakeId, { wagonIds }));
        enqueueSave("wagon", () => wagonApi.updateWagon(wagonId, { rakeId }));
      },
      markDefective: (wagonId) => {
        get().updateWagon(wagonId, { status: "REPAIR_IN_PROGRESS" });
        get().log({ actor: "user", action: "Wagon marked defective", wagonId });
      },

      addMemo: (m) => {
        const memo: UnitMemo = { ...m, id: newObjectId(), createdAt: new Date().toISOString() };
        set((s) => ({ memos: [...s.memos, memo] }));
        enqueueSave(`memo ${memo.memoNo}`, () => memoApi.createMemo({ ...toServer(memo), _id: memo.id } as any));
        memo.entries.forEach((e) => {
          if (memo.memoType === "sick") {
            get().upsertWorkflowForWagon(e.wagonId, memo.id);
            get().updateWagon(e.wagonId, { status: "SICK_LINE" }, "system");
          } else if (memo.memoType === "fit") {
            get().updateWagon(e.wagonId, { status: "FIT_READY" }, "system");
          }
        });
        get().log({ actor: "user", action: "Memo created", memoId: memo.id, details: memo.memoNo });
        return memo;
      },
      updateMemo: (id, patch) => {
        set((s) => ({ memos: s.memos.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
        enqueueSave("memo", () => memoApi.updateMemo(id, toServer(patch)));
        get().log({ actor: "user", action: "Memo updated", memoId: id });
      },
      removeMemo: (id) => {
        set((s) => ({ memos: s.memos.filter((m) => m.id !== id) }));
        enqueueSave("memo deletion", () => memoApi.deleteMemo(id));
      },
      archiveMemo: (id) => {
        set((s) => ({ memos: s.memos.map((m) => (m.id === id ? { ...m, archived: true } : m)) }));
        enqueueSave("memo", () => memoApi.updateMemo(id, { archived: true }));
        get().log({ actor: "user", action: "Memo archived", memoId: id });
      },
      approveMemo: (id, role, name, designation, signature, status) => {
        set((s) => ({
          memos: s.memos.map((m) => m.id === id ? {
            ...m,
            approvals: m.approvals.map((a) => a.role === role ? { ...a, name, designation, signature, status, approvedAt: new Date().toISOString() } : a),
          } : m),
        }));
        const approvals = get().memos.find((m) => m.id === id)?.approvals;
        enqueueSave("memo approval", () => memoApi.updateMemo(id, { approvals }));
        get().log({ actor: name || "user", action: `Approval ${status}`, memoId: id, details: role });
      },

      upsertWorkflowForWagon: (wagonId, memoId) => {
        const wagon = get().wagons.find((w) => w.id === wagonId);
        if (!wagon) return;
        const existing = get().workflows.find((wf) => wf.wagonId === wagonId);
        if (existing) return;
        
        const template = getWorkflowTemplate(wagon.type as string);
        const stageRecords: WorkflowStageRecord[] = template.stages.map((st) => ({
          stageName: st.name,
          targetDurationHours: st.targetDurationHours,
          status: "Pending"
        }));

        const item: WorkflowItem = {
          id: newObjectId(), wagonId, memoId, wagonNo: wagon.wagonNo, wagonType: wagon.type as string,
          currentStage: stageRecords[0].stageName, stages: stageRecords, updatedAt: new Date().toISOString(),
        };
        
        set((s) => ({ workflows: [...s.workflows, item] }));
        enqueueSave("workflow", () => workflowApi.createWorkflow({ ...toServer(item), _id: item.id } as any));
      },

      startStage: (id, stageName, staffName = "User") => {
        // Save snapshot before action
        const wfBefore = get().workflows.find(w => w.id === id);
        if (wfBefore) {
          const { actionHistory, ...wfWithoutHistory } = wfBefore;
          const snapshot: WorkflowActionHistory = {
            action: "START_STAGE", stageName,
            previousWorkflowSnapshot: JSON.stringify(wfWithoutHistory),
            createdAt: new Date().toISOString(), userName: staffName
          };
          set((s) => ({
            workflows: s.workflows.map(w => w.id === id ? { ...w, actionHistory: [...(w.actionHistory || []), snapshot] } : w),
          }));
        }

        set((s) => {
          const wf = s.workflows.find(w => w.id === id);
          if (!wf) return s;
          
          const isFirstStage = wf.stages.length > 0 && wf.stages[0].stageName === stageName;
          
          const updatedWorkflows = s.workflows.map(w => {
            if (w.id !== id) return w;
            const updatedStages = w.stages.map(st => 
              st.stageName === stageName ? { ...st, status: "In Progress" as const, startedAt: new Date().toISOString(), staffName } : st
            );
            return { ...w, stages: updatedStages, updatedAt: new Date().toISOString() };
          });

          const updatedWagons = s.wagons.map(wagon => {
            if (wagon.id === wf.wagonId) {
              let newStatus = wagon.status;
              if (stageName === "Initial Inspection") newStatus = "INSPECTION_PENDING";
              else if (stageName === "Repair / Rectification" || (!isFirstStage && wagon.status === "REPAIR_IN_PROGRESS")) newStatus = "REPAIR_IN_PROGRESS";
              else if (stageName === "Checklist / Testing") newStatus = "FIT_CERTIFICATE_PENDING";
              else if (stageName === "Final Inspection") newStatus = "FIT_CERTIFICATE_PENDING";
              else if (stageName === "SICK_LINE") newStatus = "SICK_LINE";
              else if (stageName === "Sick Reason") newStatus = "SICK_LINE";
              
              return { ...wagon, status: newStatus as any };
            }
            return wagon;
          });

          return { workflows: updatedWorkflows, wagons: updatedWagons };
        });
        
        saveWorkflow(id);
        const wf = get().workflows.find((w) => w.id === id);
        if (wf) saveWagonStatus(wf.wagonId);
        if (wf) get().log({ actor: staffName, action: "Stage Started", details: `Started ${stageName} for wagon ${wf.wagonNo}`, wagonId: wf.wagonId });
      },

      pauseStage: (id, stageName, staffName, reason) => {
        const wfBefore = get().workflows.find(w => w.id === id);
        if (wfBefore) {
          const { actionHistory, ...wfWithoutHistory } = wfBefore;
          const snapshot: WorkflowActionHistory = {
            action: "PAUSE_STAGE", stageName,
            previousWorkflowSnapshot: JSON.stringify(wfWithoutHistory),
            createdAt: new Date().toISOString(), userName: staffName, reason
          };
          set((s) => ({
            workflows: s.workflows.map(w => w.id === id ? { ...w, actionHistory: [...(w.actionHistory || []), snapshot] } : w),
          }));
        }

        set((s) => {
          const updatedWorkflows = s.workflows.map(w => {
            if (w.id !== id) return w;
            const updatedStages = w.stages.map(st => 
              st.stageName === stageName ? { ...st, status: "Paused" as const, remarks: reason ? `${st.remarks ? st.remarks + ' | ' : ''}Paused: ${reason}` : st.remarks } : st
            );
            return { ...w, stages: updatedStages, updatedAt: new Date().toISOString() };
          });
          return { workflows: updatedWorkflows };
        });

        saveWorkflow(id);
        const wf = get().workflows.find((w) => w.id === id);
        if (wf) get().log({ actor: staffName, action: "Stage Paused", details: `Paused ${stageName} for wagon ${wf.wagonNo}. Reason: ${reason || 'None'}`, wagonId: wf.wagonId });
      },

      resumeStage: (id, stageName, staffName) => {
        const wfBefore = get().workflows.find(w => w.id === id);
        if (wfBefore) {
          const { actionHistory, ...wfWithoutHistory } = wfBefore;
          const snapshot: WorkflowActionHistory = {
            action: "RESUME_STAGE", stageName,
            previousWorkflowSnapshot: JSON.stringify(wfWithoutHistory),
            createdAt: new Date().toISOString(), userName: staffName
          };
          set((s) => ({
            workflows: s.workflows.map(w => w.id === id ? { ...w, actionHistory: [...(w.actionHistory || []), snapshot] } : w),
          }));
        }

        set((s) => {
          const updatedWorkflows = s.workflows.map(w => {
            if (w.id !== id) return w;
            const updatedStages = w.stages.map(st => 
              st.stageName === stageName ? { ...st, status: "In Progress" as const } : st
            );
            return { ...w, stages: updatedStages, updatedAt: new Date().toISOString() };
          });
          return { workflows: updatedWorkflows };
        });

        saveWorkflow(id);
        const wf = get().workflows.find((w) => w.id === id);
        if (wf) get().log({ actor: staffName, action: "Stage Resumed", details: `Resumed ${stageName} for wagon ${wf.wagonNo}`, wagonId: wf.wagonId });
      },

      markStageDone: (id, stageName, staffName, inspectorName, remarks) => {
        // Save snapshot before action
        const wfBefore = get().workflows.find(w => w.id === id);
        if (wfBefore) {
          const { actionHistory, ...wfWithoutHistory } = wfBefore;
          const snapshot: WorkflowActionHistory = {
            action: "MARK_STAGE_DONE", stageName,
            previousWorkflowSnapshot: JSON.stringify(wfWithoutHistory),
            createdAt: new Date().toISOString(), userName: inspectorName, reason: remarks
          };
          set((s) => ({
            workflows: s.workflows.map(w => w.id === id ? { ...w, actionHistory: [...(w.actionHistory || []), snapshot] } : w),
          }));
        }

        set((s) => ({
          workflows: s.workflows.map(wf => {
            if (wf.id !== id) return wf;
            const updatedStages = wf.stages.map(st => {
              if (st.stageName === stageName) {
                const now = new Date();
                const started = st.startedAt ? new Date(st.startedAt) : now;
                const diffMs = now.getTime() - started.getTime();
                const durationHours = diffMs / (1000 * 60 * 60);
                return { ...st, status: "Done" as const, completedAt: now.toISOString(), durationHours, staffName, inspectorName, sscJeName: inspectorName, remarks };
              }
              return st;
            });
            return { ...wf, stages: updatedStages, updatedAt: new Date().toISOString() };
          })
        }));
        const wf = get().workflows.find((w) => w.id === id);
        if (wf) {
          saveWorkflow(id);
          get().log({ actor: inspectorName, action: "Stage Marked Done", details: `Stage ${stageName} completed for wagon ${wf.wagonNo}. Remarks: ${remarks}`, wagonId: wf.wagonId });
          
          // INTERCONNECT: If all workflow stages are done, automatically mark wagon as Fit For Loading
          const allDone = wf.stages.every(st => st.status === "Done");
          if (allDone) {
            get().updateWagon(wf.wagonId, { status: "FIT_READY" }, inspectorName);
          }

          // Generate Notifications
          if (stageName.includes("Steam")) {
            notificationApi.createNotification({
              type: "SYSTEM_ALERT", title: "Steam Completed", message: `Steam cleaning completed for wagon ${wf.wagonNo}`,
              refModel: "Wagon", refId: wf.wagonId, targetRoles: ["admin", "employee"]
            }).catch(console.error);
          } else if (stageName.includes("Repair")) {
            notificationApi.createNotification({
              type: "STATUS_UPDATE", title: "Repair Completed", message: `Repairs completed for wagon ${wf.wagonNo}`,
              refModel: "Wagon", refId: wf.wagonId, targetRoles: ["admin", "employee"]
            }).catch(console.error);
          }
        }
      },

      advanceWorkflow: (id, toStage) => {
        // Save snapshot before action
        const wfBefore = get().workflows.find(w => w.id === id);
        if (wfBefore) {
          const { actionHistory, ...wfWithoutHistory } = wfBefore;
          const snapshot: WorkflowActionHistory = {
            action: "ADVANCE_WORKFLOW", stageName: toStage,
            previousWorkflowSnapshot: JSON.stringify(wfWithoutHistory),
            createdAt: new Date().toISOString(), userName: "user",
          };
          set((s) => ({
            workflows: s.workflows.map(w => w.id === id ? { ...w, actionHistory: [...(w.actionHistory || []), snapshot] } : w),
          }));
        }

        set((s) => {
          const wf = s.workflows.find(w => w.id === id);
          if (!wf) return s;

          const updatedWorkflows = s.workflows.map((w) => {
            if (w.id !== id) return w;
            const updatedStages = w.stages.map(st => 
              st.stageName === toStage ? { ...st, status: "In Progress" as const, startedAt: new Date().toISOString() } : st
            );
            return { ...w, currentStage: toStage, stages: updatedStages, updatedAt: new Date().toISOString() };
          });

          const updatedWagons = s.wagons.map(wagon => {
            if (wagon.id === wf.wagonId) {
              let newStatus = wagon.status;
              if (toStage === "Initial Inspection") newStatus = "INSPECTION_PENDING";
              else if (toStage === "Repair / Rectification" || wagon.status === "REPAIR_IN_PROGRESS") newStatus = "REPAIR_IN_PROGRESS";
              else if (toStage === "Checklist / Testing") newStatus = "FIT_CERTIFICATE_PENDING";
              else if (toStage === "Final Inspection") newStatus = "FIT_CERTIFICATE_PENDING";
              else if (toStage === "SICK_LINE") newStatus = "SICK_LINE";
              else if (toStage === "Sick Reason") newStatus = "SICK_LINE";
              
              return { ...wagon, status: newStatus as any };
            }
            return wagon;
          });

          return { workflows: updatedWorkflows, wagons: updatedWagons };
        });
        const wf = get().workflows.find((w) => w.id === id);
        if (wf) {
          saveWorkflow(id);
          saveWagonStatus(wf.wagonId);
          get().log({ actor: "user", action: "Moved to Next Stage", details: `Advanced to ${toStage} for wagon ${wf.wagonNo}`, wagonId: wf.wagonId });
          
          if (toStage.includes("Inspection")) {
            notificationApi.createNotification({
              type: "ACTION_REQUIRED", title: "Inspection Pending", message: `Wagon ${wf.wagonNo} is waiting for ${toStage}`,
              refModel: "Wagon", refId: wf.wagonId, targetRoles: ["admin", "employee"]
            }).catch(console.error);
          }
        }
      },

      markWagonFit: (wagonId, fitConfirmation) => {
        const wf = get().workflows.find((w) => w.wagonId === wagonId);
        const wagon = get().wagons.find(w => w.id === wagonId);
        const isTankWagon = wagon && ["BTPN", "BTPFLN", "BTPNHS", "BTPGLN"].includes((wagon.type || "").toUpperCase());
        
        // Validate: tank wagons must have all workflow stages Done
        if (isTankWagon && wf) {
          const allDone = wf.stages.every(st => st.status === "Done");
          if (!allDone) {
            return { success: false, error: "Workflow is not completed. Complete all stages before marking wagon Fit." };
          }
          // Save snapshot for undo
          const { actionHistory, ...wfWithoutHistory } = wf;
          const snapshot: WorkflowActionHistory = {
            action: "MARK_FIT", stageName: wf.currentStage,
            previousWorkflowSnapshot: JSON.stringify(wfWithoutHistory),
            createdAt: new Date().toISOString(), userName: "user",
          };
          set((s) => ({
            workflows: s.workflows.map(w => w.id === wf.id ? { ...w, actionHistory: [...(w.actionHistory || []), snapshot] } : w),
          }));
          saveWorkflow(wf.id);
        }
        
        // Ensure regular wagons can pass without fitConfirmation
        get().updateWagon(wagonId, { status: "FIT_READY", fitConfirmation });
        if (wf) {
          get().log({ actor: fitConfirmation?.inspectorName || "user", action: "Wagon Marked Fit", details: `Wagon ${wf.wagonNo} marked Fit For Loading`, wagonId });
          notificationApi.createNotification({
            type: "SYSTEM_ALERT", title: "Certificate Issued", message: `Fit Certificate issued for wagon ${wf.wagonNo}`,
            refModel: "Wagon", refId: wagonId, targetRoles: ["admin", "employee"]
          }).catch(console.error);
        }
        return { success: true };
      },

      updateInspectionChecklist: (wagonId, patch) => {
        set((s) => ({
          wagons: s.wagons.map((w) => {
            if (w.id === wagonId) {
              return {
                ...w,
                inspectionChecklist: {
                  ...(w.inspectionChecklist || {}),
                  ...patch,
                }
              };
            }
            return w;
          })
        }));
        const inspectionChecklist = get().wagons.find((w) => w.id === wagonId)?.inspectionChecklist;
        if (inspectionChecklist) enqueueSave("inspection checklist", () => wagonApi.updateWagon(wagonId, { inspectionChecklist }));
      },

      undoLastWorkflowAction: (wagonId, reason) => {
        const wf = get().workflows.find(w => w.wagonId === wagonId);
        if (!wf || !wf.actionHistory || wf.actionHistory.length === 0) {
          return { success: false, error: "No action to undo." };
        }

        const lastAction = wf.actionHistory[wf.actionHistory.length - 1];
        const previousWf: WorkflowItem = JSON.parse(lastAction.previousWorkflowSnapshot);
        const newHistory = wf.actionHistory.slice(0, -1);

        // Restore workflow to previous state
        set((s) => ({
          workflows: s.workflows.map(w => w.id === wf.id ? {
            ...previousWf,
            actionHistory: newHistory,
          } : w),
        }));
        saveWorkflow(wf.id);

        // If the undone action was MARK_FIT, restore wagon status
        if (lastAction.action === "MARK_FIT") {
          get().updateWagon(wagonId, { status: "REPAIR_IN_PROGRESS" as any });
        }
        // If undo START_STAGE on first stage, restore to Sick Line
        if (lastAction.action === "START_STAGE") {
          const isFirstStage = previousWf.stages.length > 0 && previousWf.currentStage === previousWf.stages[0].stageName;
          if (isFirstStage) {
            get().updateWagon(wagonId, { status: "SICK_LINE" as any });
          }
        }

        const undoReason = reason || "Workflow action undone by user.";
        get().log({ actor: "user", action: `Undo ${lastAction.action}`, wagonId, details: `Undone stage: ${lastAction.stageName}. Reason: ${undoReason}` });
        return { success: true };
      },

      debugWorkflow: (wagonId) => {
        const wagon = get().wagons.find(w => w.id === wagonId);
        const wf = get().workflows.find(w => w.wagonId === wagonId);
        if (wagon) {
          console.group(`🚂 Workflow Debug: Wagon ${wagon.wagonNo}`);
          console.log(`Current Status: ${wagon.status}`);
          console.log(`Current Workflow Stage: ${wf ? wf.currentStage : 'None'}`);
          console.log(`Repair Count: ${wagon.repairTasks?.length || 0}`);
          console.log(`Fit Certificate State: ${wagon.fitConfirmation ? 'Issued' : 'Pending'}`);
          console.groupEnd();
        }
      },

      addEmployee: (e) => {
        const emp: Employee = { ...e, id: newObjectId() };
        set((s) => ({ employees: [...s.employees, emp] }));
        return emp;
      },
      updateEmployee: (id, patch) => set((s) => ({ employees: s.employees.map((e) => e.id === id ? { ...e, ...patch } : e) })),
      removeEmployee: (id) => set((s) => ({ employees: s.employees.filter((e) => e.id !== id) })),

      log: (e) => {
        let userId: string | undefined;
        let userEmail: string | undefined;
        let userName: string | undefined;
        let userRole: string | undefined;

        // Try to infer department based on action/details
        let department = "Operations";
        const text = `${e.action} ${e.details || ""}`.toLowerCase();
        if (text.includes("steam")) department = "Steam Department";
        else if (text.includes("degass") || text.includes("purge")) department = "Degassing Department";
        else if (text.includes("inspect")) department = "Inspection Department";
        else if (text.includes("repair")) department = "Repair Department";

        const logEntry = { 
          ...e, id: newObjectId(), at: new Date().toISOString(), userId, userEmail, userName, userRole 
        };

        set((s) => ({
          audit: [logEntry, ...s.audit].slice(0, 1000),
        }));

        // Fire to backend async
        auditApi.createAuditLog({
          action: e.action,
          metadata: {
            actor: e.actor,
            department,
            details: e.details,
            wagonId: e.wagonId,
            memoId: e.memoId
          }
        }).catch(err => console.error("Failed to push audit log", err));
      },

      addDocumentMeta: (doc) => {
        set((s) => {
          // Increment version if a document of the same type already exists for this wagon
          const existingDocs = s.documents.filter(d => d.wagonId === doc.wagonId && d.type === doc.type);
          let newVersion = 1;
          if (existingDocs.length > 0) {
            newVersion = Math.max(...existingDocs.map(d => d.version)) + 1;
          }
          return { documents: [...s.documents, { ...doc, version: newVersion }] };
        });
        get().log({ actor: doc.uploadedBy, action: "Document Uploaded", details: `Uploaded ${doc.type}: ${doc.name}`, wagonId: doc.wagonId });
      },

      removeDocumentMeta: (id) => {
        const doc = get().documents.find(d => d.id === id);
        set((s) => ({ documents: s.documents.filter(d => d.id !== id) }));
        if (doc) {
          get().log({ actor: "System", action: "Document Deleted", details: `Deleted ${doc.type}: ${doc.name}`, wagonId: doc.wagonId });
        }
      },

      getWagonDocuments: (wagonId) => {
        return get().documents.filter(d => d.wagonId === wagonId).sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
      },

      fetchMasterData: async () => {
        try {
          const data = await masterDataApi.getAll();
          set({ masterData: data });
        } catch (error) {
          console.error("Failed to fetch master data", error);
        }
      },
      addMasterData: async (data) => {
        try {
          const record = await masterDataApi.create(data);
          set(s => ({ masterData: [...s.masterData, record] }));
        } catch (error) {
          console.error("Failed to create master data", error);
          throw error;
        }
      },
      updateMasterData: async (id, patch) => {
        try {
          const record = await masterDataApi.update(id, patch);
          set(s => ({ masterData: s.masterData.map(md => md._id === id ? record : md) }));
        } catch (error) {
          console.error("Failed to update master data", error);
          throw error;
        }
      },
      deleteMasterData: async (id) => {
        try {
          await masterDataApi.delete(id);
          set(s => ({ masterData: s.masterData.filter(md => md._id !== id) }));
        } catch (error) {
          console.error("Failed to delete master data", error);
          throw error;
        }
      }
  })
);
