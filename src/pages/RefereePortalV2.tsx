import { useState, useEffect, useRef } from "react";
import { useParams } from "react-router-dom";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { ShieldCheck, CheckCircle2, ArrowRight, Loader2, AlertCircle, Mic, MicOff } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiV2, RefereePortalData } from "@/services/apiV2";

const DEFAULT_REFEREE_QUESTIONS = [
  { id: "4.1", text: "How do you know the candidate, and for how long?", hint: "Validates tenure and relationship context against their CV." },
  { id: "4.2", text: "Describe something they did that made a real difference.", hint: "Provides independent corroboration for their past work achievements." },
  { id: "4.3", text: "What would you ask them to do more of?", hint: "Highlights their highest-impact strengths." },
  { id: "4.4", text: "In what situations do they need the most support?", hint: "Identifies manager onboarding needs (not a penalty)." },
  { id: "4.5", text: "Would you work with them again? Why?", hint: "Evaluates endorsement specificity." },
];

export const RefereePortalV2 = () => {
  const { token } = useParams<{ token: string }>();
  const { toast } = useToast();
  const [candidateName, setCandidateName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [questions, setQuestions] = useState(DEFAULT_REFEREE_QUESTIONS);
  const [recordingQId, setRecordingQId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({
    "4.1": "",
    "4.2": "",
    "4.3": "",
    "4.4": "",
    "4.5": "",
  });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const recognitionRef = useRef<any>(null);
  const activeQIdRef = useRef<string | null>(null);
  const baseTextRef = useRef<string>("");
  const sessionFinalRef = useRef<string>("");
  const isStoppingIntentionallyRef = useRef<boolean>(false);

  useEffect(() => {
    return () => {
      isStoppingIntentionallyRef.current = true;
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch (e) {}
      }
    };
  }, []);

  const startRecognitionSession = (questionId: string) => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = "en-US";
      recognitionRef.current = recognition;

      recognition.onresult = (event: any) => {
        let currentFinal = "";
        let currentInterim = "";

        for (let i = 0; i < event.results.length; i++) {
          const chunk = event.results[i][0]?.transcript || "";
          if (event.results[i].isFinal) {
            currentFinal += chunk + " ";
          } else {
            currentInterim += chunk;
          }
        }

        sessionFinalRef.current = currentFinal.trim();
        const full = [
          baseTextRef.current,
          sessionFinalRef.current,
          currentInterim.trim()
        ]
          .filter(Boolean)
          .join(" ")
          .replace(/\s+/g, " ")
          .trim();

        setAnswers((prev) => ({
          ...prev,
          [questionId]: full,
        }));
      };

      recognition.onerror = () => {
        if (!isStoppingIntentionallyRef.current) {
          setRecordingQId(null);
          activeQIdRef.current = null;
        }
      };

      recognition.onend = () => {
        if (sessionFinalRef.current) {
          baseTextRef.current = [baseTextRef.current, sessionFinalRef.current]
            .filter(Boolean)
            .join(" ")
            .replace(/\s+/g, " ")
            .trim();
          sessionFinalRef.current = "";
        }

        if (!isStoppingIntentionallyRef.current && activeQIdRef.current === questionId) {
          try {
            recognition.start();
          } catch (e) {
            setRecordingQId(null);
            activeQIdRef.current = null;
          }
        } else {
          setRecordingQId(null);
          activeQIdRef.current = null;
        }
      };

      recognition.start();
    } catch (e) {
      console.warn("Speech recognition error:", e);
      setRecordingQId(null);
      activeQIdRef.current = null;
    }
  };

  const toggleVoiceInput = (questionId: string) => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast({
        title: "Speech Not Supported",
        description: "Your browser does not support live speech recognition. You can type your response.",
      });
      return;
    }

    if (activeQIdRef.current === questionId) {
      isStoppingIntentionallyRef.current = true;
      activeQIdRef.current = null;
      setRecordingQId(null);
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch (e) {}
      }
      return;
    }

    if (recognitionRef.current) {
      isStoppingIntentionallyRef.current = true;
      try { recognitionRef.current.stop(); } catch (e) {}
    }

    isStoppingIntentionallyRef.current = false;
    activeQIdRef.current = questionId;
    setRecordingQId(questionId);
    baseTextRef.current = (answers[questionId] || "").trim();
    sessionFinalRef.current = "";

    toast({
      title: "Microphone Active",
      description: "Speak your response. You can pause and resume without losing prior words.",
    });

    startRecognitionSession(questionId);
  };

  const loadPortalData = async () => {
    if (!token) {
      setFetchError("Invalid or expired reference link.");
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setFetchError(null);
      const data: RefereePortalData = await apiV2.getRefereePortal(token);
      if (data) {
        setCandidateName(data.candidate_name || "Candidate");
        setJobTitle(data.job_title || "Role");
        setCompanyName(data.company_name || "Aimploy Partner");
        if (data.questions && data.questions.length > 0) {
          setQuestions(
            data.questions.map((q) => ({
              id: q.id,
              text: q.question,
              hint: q.captures || "Provides independent corroboration for their application.",
            }))
          );
        }
      }
    } catch (err: any) {
      console.error("Failed to load referee portal:", err);
      setFetchError(err.message || "Invalid or expired reference link.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPortalData();
  }, [token]);

  const handleSubmit = async () => {
    if (!answers["4.1"] || !answers["4.2"] || !answers["4.5"]) {
      toast({
        title: "Required Fields Missing",
        description: "Please answer at least questions 4.1, 4.2, and 4.5.",
        variant: "destructive",
      });
      return;
    }

    try {
      setSubmitting(true);
      if (token) {
        await apiV2.submitRefereeResponse(token, {
          answers,
          client_device_fingerprint: navigator.userAgent,
        });
      }
      setSubmitted(true);
      toast({
        title: "Endorsement Recorded",
        description: "Thank you for verifying and supporting the candidate's career journey.",
      });
    } catch (err: any) {
      toast({
        title: "Submission Failed",
        description: err.message || "Could not record endorsement. Please try again.",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-muted/20">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Loading verification portal...</p>
        </div>
      </div>
    );
  }

  if (fetchError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-muted/20">
        <Card className="max-w-md w-full text-center p-8 border-destructive/30 shadow-xl">
          <CardContent className="space-y-4 pt-4">
            <AlertCircle className="w-12 h-12 text-destructive mx-auto" />
            <h2 className="text-xl font-bold">Invalid or Expired Reference Link</h2>
            <p className="text-sm text-muted-foreground">{fetchError}</p>
            <Button variant="outline" size="sm" onClick={loadPortalData}>
              Try Again
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-muted/20">
        <Card className="max-w-md w-full text-center p-8 border-emerald-500/20 shadow-xl">
          <CardContent className="space-y-4 pt-4">
            <CheckCircle2 className="w-16 h-16 text-emerald-500 mx-auto" />
            <h2 className="text-2xl font-bold">Thank You!</h2>
            <p className="text-sm text-muted-foreground">
              Your endorsement for <strong>{candidateName}</strong> has been securely submitted and linked to their application for <strong>{jobTitle}</strong>.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-12 px-4 bg-muted/10">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Header */}
        <div className="text-center space-y-2">
          <Badge className="bg-primary/10 text-primary hover:bg-primary/20 border-primary/20 px-3 py-1">
            <ShieldCheck className="w-3.5 h-3.5 mr-1" /> Witness Network Verification
          </Badge>
          <h1 className="text-2xl font-bold">Reference Endorsement for {candidateName}</h1>
          <p className="text-sm text-muted-foreground">
            Role: <strong>{jobTitle}</strong> at <strong>{companyName}</strong>
          </p>
        </div>

        <Card className="shadow-lg border-primary/20">
          <CardHeader>
            <CardTitle className="text-lg">5 Quick Verification Questions (~2 mins)</CardTitle>
            <CardDescription>
              Your honest perspective provides independent corroboration and helps the hiring team understand how to best support {candidateName}.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {questions.map((q) => (
              <div key={q.id} className="space-y-2 p-3 rounded-lg border border-border/50 bg-card/50">
                <div className="flex items-start justify-between gap-2">
                  <Label className="text-sm font-semibold flex items-start gap-2">
                    <Badge variant="outline" className="text-xs mt-0.5">{q.id}</Badge>
                    <span>{q.text}</span>
                  </Label>
                  <Button
                    type="button"
                    variant={recordingQId === q.id ? "destructive" : "outline"}
                    size="sm"
                    className="h-7 text-xs flex items-center gap-1.5 shrink-0"
                    onClick={() => toggleVoiceInput(q.id)}
                  >
                    {recordingQId === q.id ? (
                      <>
                        <MicOff className="w-3.5 h-3.5 animate-pulse" />
                        Listening...
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5" />
                        Voice Input
                      </>
                    )}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">{q.hint}</p>
                <Textarea
                  value={answers[q.id] || ""}
                  onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                  placeholder="Share a concise, concrete example (or click Voice Input to speak)..."
                  className="text-sm min-h-[90px]"
                />
              </div>
            ))}
          </CardContent>
          <CardFooter>
            <Button onClick={handleSubmit} disabled={submitting} className="w-full bg-primary hover:bg-primary/90">
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Submitting...
                </>
              ) : (
                <>
                  Submit Endorsement <ArrowRight className="w-4 h-4 ml-2" />
                </>
              )}
            </Button>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
};

export default RefereePortalV2;
