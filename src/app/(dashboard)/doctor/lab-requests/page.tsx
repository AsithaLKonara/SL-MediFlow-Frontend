"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/components/providers/AuthProvider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Clock, CheckCircle, FileText, RefreshCw, Search, UserCheck, Hospital, Phone } from "lucide-react";
import { toast } from "sonner";

export default function DoctorLabRequestsPage() {
  const { token, user } = useAuth();
  const [pendingRequests, setPendingRequests] = useState<any[]>([]);
  const [completedReports, setCompletedReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [scope, setScope] = useState<"MY" | "ALL">("MY");
  const [searchQuery, setSearchQuery] = useState("");

  const fetchLabData = async (activeScope = scope) => {
    const activeToken = token || (typeof window !== "undefined" ? localStorage.getItem("token") : "");
    const activeUser = user || (typeof window !== "undefined" && localStorage.getItem("user") ? JSON.parse(localStorage.getItem("user")!) : null);
    if (!activeUser?.id || !activeToken) return;
    try {
      setLoading(true);
      const queryParam = activeScope === "ALL" ? "scope=ALL" : `doctorId=${activeUser.id}`;
      const [pendingRes, completedRes] = await Promise.all([
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/lab/requests?${queryParam}`, {
          headers: { Authorization: `Bearer ${activeToken}` }
        }),
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/lab/reports?${queryParam}`, {
          headers: { Authorization: `Bearer ${activeToken}` }
        })
      ]);

      if (pendingRes.ok) {
        const data = await pendingRes.json();
        setPendingRequests(Array.isArray(data) ? data : []);
      }
      
      if (completedRes.ok) {
        const data = await completedRes.json();
        setCompletedReports(Array.isArray(data) ? data : []);
      }
    } catch (error) {
      console.error("Failed to fetch lab requests", error);
      toast.error("Failed to load lab requests");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLabData(scope);
  }, [user, token, scope]);

  const viewReport = (report: any) => {
    const url = report?.reportUrl || (report?.id ? `/reports/${report.id.slice(0, 8).toUpperCase()}` : null);
    if (!url) {
      toast.error("Report URL not found");
      return;
    }
    window.open(url, '_blank');
  };

  const q = searchQuery.toLowerCase().trim();
  const filteredCompleted = completedReports.filter((r) => {
    if (!q) return true;
    const name = r.Patient?.fullName?.toLowerCase() || "";
    const phone = r.Patient?.phone || "";
    const tests = (r.items || []).map((i: any) => i.LabTest?.name?.toLowerCase() || "").join(" ");
    return name.includes(q) || phone.includes(q) || tests.includes(q);
  });

  const filteredPending = pendingRequests.filter((r) => {
    if (!q) return true;
    const name = r.Patient?.fullName?.toLowerCase() || "";
    const phone = r.Patient?.phone || r.patientPhone || "";
    const tests = (r.items || []).map((i: any) => i.LabTest?.name?.toLowerCase() || "").join(" ");
    return name.includes(q) || phone.includes(q) || tests.includes(q);
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-500 max-w-7xl mx-auto">
      {/* Top Header & Scope Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-border">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-foreground">Lab Requests & Reports</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Track the status of patients' lab tests and view published diagnostic results.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {/* Scope Selector: My Patients vs All Hospital */}
          <div className="flex items-center bg-muted/60 p-1 rounded-lg border border-border">
            <Button
              type="button"
              size="sm"
              variant={scope === "MY" ? "default" : "ghost"}
              onClick={() => setScope("MY")}
              className="text-xs h-8 gap-1.5 px-3"
            >
              <UserCheck className="w-3.5 h-3.5" />
              My Patients
            </Button>
            <Button
              type="button"
              size="sm"
              variant={scope === "ALL" ? "default" : "ghost"}
              onClick={() => setScope("ALL")}
              className="text-xs h-8 gap-1.5 px-3"
            >
              <Hospital className="w-3.5 h-3.5" />
              All Hospital Reports
            </Button>
          </div>

          <Button
            size="sm"
            variant="outline"
            onClick={() => fetchLabData(scope)}
            disabled={loading}
            className="h-8 gap-1 text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Search Input Bar */}
      <div className="flex items-center gap-2 max-w-md">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
          <Input
            placeholder="Search patient name, phone, or test..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 h-9 text-sm"
          />
        </div>
        {searchQuery && (
          <Button variant="ghost" size="sm" onClick={() => setSearchQuery("")} className="h-9 text-xs">
            Clear
          </Button>
        )}
      </div>

      <Tabs defaultValue="completed" className="w-full">
        <TabsList className="mb-4">
          <TabsTrigger value="completed" className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-500" />
            Published Reports
            <Badge variant="secondary" className="ml-2 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              {filteredCompleted.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="pending" className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-500" />
            Pending Requests
            <Badge variant="secondary" className="ml-2 bg-amber-500/10 text-amber-600 dark:text-amber-400">
              {filteredPending.length}
            </Badge>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="completed">
          <Card className="border border-border">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="py-4">Date</TableHead>
                    <TableHead>Patient</TableHead>
                    <TableHead>Tests Requested</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-12 text-muted-foreground">
                        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-primary" />
                        Loading published reports...
                      </TableCell>
                    </TableRow>
                  ) : filteredCompleted.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-12 text-muted-foreground">
                        {searchQuery ? "No published reports matching search." : "No published reports found."}
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredCompleted.map((report) => (
                      <TableRow key={report.id} className="hover:bg-muted/40 transition-colors">
                        <TableCell className="font-medium whitespace-nowrap text-xs">
                          {new Date(report.requestedAt).toLocaleString("en-US", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit"
                          })}
                        </TableCell>
                        <TableCell>
                          <div className="font-semibold text-foreground text-sm">{report.Patient?.fullName || "Patient"}</div>
                          <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                            {report.Patient?.phone && (
                              <span className="flex items-center gap-1">
                                <Phone className="w-3 h-3" /> {report.Patient.phone}
                              </span>
                            )}
                            {report.Visit?.tokenNumber && (
                              <Badge variant="outline" className="text-[10px] px-1 py-0">
                                Token #{report.Visit.tokenNumber}
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {report.items?.map((item: any) => (
                              <Badge key={item.id} variant="outline" className="text-xs bg-muted/30">
                                {item.LabTest?.name || "Test"}
                              </Badge>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20">
                            Published
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => viewReport(report)}
                            data-testid={`view-report-btn-${report.id}`}
                            className="gap-1.5 text-xs text-primary border-primary/20 hover:bg-primary/10"
                          >
                            <FileText className="w-4 h-4" /> View Report
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="pending">
          <Card className="border border-border">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="py-4">Requested</TableHead>
                    <TableHead>Patient</TableHead>
                    <TableHead>Tests</TableHead>
                    <TableHead>Priority</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-12 text-muted-foreground">
                        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-primary" />
                        Loading pending requests...
                      </TableCell>
                    </TableRow>
                  ) : filteredPending.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-12 text-muted-foreground">
                        {searchQuery ? "No pending requests matching search." : "No pending lab requests."}
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredPending.map((req) => (
                      <TableRow key={req.id} className="hover:bg-muted/40 transition-colors">
                        <TableCell className="whitespace-nowrap text-xs">
                          {new Date(req.requestedAt).toLocaleString("en-US", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit"
                          })}
                        </TableCell>
                        <TableCell>
                          <div className="font-semibold text-foreground text-sm">{req.Patient?.fullName || "Patient"}</div>
                          <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                            {(req.Patient?.phone || req.patientPhone) && (
                              <span className="flex items-center gap-1">
                                <Phone className="w-3 h-3" /> {req.Patient?.phone || req.patientPhone}
                              </span>
                            )}
                            {req.tokenNumber && (
                              <Badge variant="outline" className="text-[10px] px-1 py-0">
                                Token #{req.tokenNumber}
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {req.items?.map((item: any) => (
                              <Badge key={item.id} variant="outline" className="text-xs bg-muted/30">
                                {item.LabTest?.name || "Test"}
                              </Badge>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={req.priority === "URGENT" ? "destructive" : "secondary"} className="text-xs">
                            {req.priority}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20 text-xs">
                            {req.status ? req.status.replace("_", " ") : "PENDING"}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
