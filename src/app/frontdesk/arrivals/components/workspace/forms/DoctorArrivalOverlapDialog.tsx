"use client";

import React from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Users, LogOut, Loader2 } from "lucide-react";

export interface ConflictingDoctorInfo {
  id?: string;
  fullName?: string;
}

export interface ConflictData {
  conflict?: boolean;
  conflictType?: string;
  message?: string;
  conflictingDoctor?: ConflictingDoctorInfo | null;
  roomId?: string;
  roomNumber?: string;
  existingStartTime?: string | null;
  existingEndTime?: string | null;
}

interface DoctorArrivalOverlapDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conflictData: ConflictData | null;
  arrivingDoctorName: string;
  onIgnore: () => void;
  onOverride: () => void;
  isLoading?: boolean;
}

export function DoctorArrivalOverlapDialog({
  open,
  onOpenChange,
  conflictData,
  arrivingDoctorName,
  onIgnore,
  onOverride,
  isLoading = false,
}: DoctorArrivalOverlapDialogProps) {
  const roomNumber = conflictData?.roomNumber || "Selected Room";
  const rawConflicting = conflictData?.conflictingDoctor?.fullName || "Another Doctor";
  const conflictingDoctorName = rawConflicting.startsWith("Dr.") ? rawConflicting : `Dr. ${rawConflicting}`;
  const arrivingDoc = arrivingDoctorName.startsWith("Dr.") ? arrivingDoctorName : `Dr. ${arrivingDoctorName}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="dialog-arrival-overlap"
        role="dialog"
        aria-labelledby="arrival-overlap-title"
        aria-describedby="arrival-overlap-desc"
        className="sm:max-w-[560px] p-6 border-amber-500/30 bg-background text-foreground shadow-2xl rounded-2xl"
      >
        <DialogHeader className="space-y-3">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-full bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div>
              <DialogTitle
                id="arrival-overlap-title"
                className="text-lg font-bold tracking-tight text-foreground"
              >
                Doctor Arrival Overlap Detected
              </DialogTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Room scheduling and attendance conflict
              </p>
            </div>
          </div>

          <DialogDescription
            id="arrival-overlap-desc"
            className="text-sm text-foreground/90 bg-amber-500/10 border border-amber-500/25 rounded-xl p-3.5 leading-relaxed"
          >
            Room{" "}
            <span className="font-semibold text-amber-700 dark:text-amber-300">
              {roomNumber}
            </span>{" "}
            is currently occupied by{" "}
            <span className="font-semibold text-amber-700 dark:text-amber-300">
              {conflictingDoctorName}
            </span>
            . Marking{" "}
            <span className="font-semibold text-foreground">
              {arrivingDoc}
            </span>{" "}
            as arrived creates a concurrent room overlap.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 my-2">
          {/* Ignore option card */}
          <div className="p-3.5 rounded-xl border border-border bg-card/60 hover:bg-card/90 transition-colors flex items-start gap-3">
            <div className="mt-0.5 p-2 rounded-lg bg-primary/10 text-primary shrink-0">
              <Users className="h-4 w-4" />
            </div>
            <div className="space-y-1">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Option 1: Ignore & Proceed (Co-working)
              </h4>
              <p className="text-xs text-muted-foreground leading-normal">
                Permit <span className="font-medium text-foreground">{arrivingDoc}</span> to check into Room{" "}
                <span className="font-medium text-foreground">{roomNumber}</span> alongside{" "}
                <span className="font-medium text-foreground">{conflictingDoctorName}</span>. Both doctors will remain active in the room.
              </p>
            </div>
          </div>

          {/* Override option card */}
          <div className="p-3.5 rounded-xl border border-red-500/20 bg-red-500/5 hover:bg-red-500/10 transition-colors flex items-start gap-3">
            <div className="mt-0.5 p-2 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 shrink-0">
              <LogOut className="h-4 w-4" />
            </div>
            <div className="space-y-1">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-red-600 dark:text-red-400">
                Option 2: Override & Reassign Room
              </h4>
              <p className="text-xs text-muted-foreground leading-normal">
                Supersede the room occupancy. Room{" "}
                <span className="font-medium text-foreground">{roomNumber}</span> will be released from{" "}
                <span className="font-medium text-foreground">{conflictingDoctorName}</span> and reassigned exclusively to{" "}
                <span className="font-medium text-foreground">{arrivingDoc}</span>.
              </p>
            </div>
          </div>
        </div>

        <DialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-border">
          <Button
            type="button"
            variant="outline"
            data-testid="btn-arrival-cancel"
            onClick={() => onOpenChange(false)}
            disabled={isLoading}
            className="sm:mr-auto"
          >
            Cancel
          </Button>

          <Button
            type="button"
            variant="outline"
            data-testid="btn-arrival-ignore"
            onClick={onIgnore}
            disabled={isLoading}
            className="border-amber-500/40 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 hover:text-amber-800 dark:hover:text-amber-300 font-medium"
          >
            {isLoading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Ignore & Proceed
          </Button>

          <Button
            type="button"
            data-testid="btn-arrival-override"
            onClick={onOverride}
            disabled={isLoading}
            className="bg-red-600 hover:bg-red-700 text-white font-medium"
          >
            {isLoading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Override & Reassign Room
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
