import { WagonRepair } from "@/lib/wagonData";

interface WagonDiagramProps {
  wagon: WagonRepair;
  selectedLocation?: string;
  onSelectLocation?: (location: string) => void;
}

export function WagonDiagram({ wagon, selectedLocation, onSelectLocation }: WagonDiagramProps) {
  // A simple visual illustration using HTML/CSS
  const locations = [
    { id: "roof", label: "ROOF", className: "col-span-3 h-8 bg-slate-200 dark:bg-slate-800 rounded-t-md" },
    { id: "left", label: "LEFT SIDE", className: "row-span-2 col-span-1 bg-slate-300 dark:bg-slate-700 h-24" },
    { id: "center", label: "CENTER", className: "row-span-2 col-span-1 bg-slate-400 dark:bg-slate-600 h-24" },
    { id: "right", label: "RIGHT SIDE", className: "row-span-2 col-span-1 bg-slate-300 dark:bg-slate-700 h-24" },
    { id: "underframe", label: "UNDERFRAME", className: "col-span-3 h-6 bg-slate-800 dark:bg-slate-900 text-white rounded-b-md" },
    { id: "bogie-a", label: "BOGIE A", className: "col-span-1 h-12 bg-slate-500 rounded-full mt-2 w-16 mx-auto" },
    { id: "bogie-b", label: "BOGIE B", className: "col-span-1 col-start-3 h-12 bg-slate-500 rounded-full mt-2 w-16 mx-auto" }
  ];

  return (
    <div className="w-full max-w-sm mx-auto my-6 select-none">
      <div className="grid grid-cols-3 gap-1 text-center text-[10px] font-bold text-slate-700 dark:text-slate-300">
        {locations.map(loc => (
          <div
            key={loc.id}
            onClick={() => onSelectLocation?.(loc.id)}
            className={`
              flex items-center justify-center cursor-pointer transition-all border-2
              ${loc.className}
              ${selectedLocation === loc.id ? 'border-primary shadow-[0_0_10px_rgba(var(--primary),0.5)] ring-2 ring-primary ring-offset-2' : 'border-transparent hover:border-primary/50'}
            `}
          >
            {loc.label}
          </div>
        ))}
      </div>
      <div className="text-center text-xs text-muted-foreground mt-4 italic">
        Select a section to filter defects by location
      </div>
    </div>
  );
}
