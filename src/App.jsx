import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useSearchParams, useNavigate } from 'react-router-dom';
import { Toaster } from '@/components/ui/sonner';
import { toast } from 'sonner';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { ActiveBrandProvider } from '@/contexts/ActiveBrandContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { CommandCenterProvider } from '@/contexts/CommandCenterContext';
import ChatBubble from '@/components/command-center/ChatBubble';
import ReviewWidget from './components/review/ReviewWidget';
import StudioNotificationBadge from '@/components/studio/StudioNotificationBadge';
import CommandCenterPage from './pages/CommandCenterPage';

// Silence all non-error toasts — only show toast.error() and toast.warning()
toast.success = () => {};
toast.info = () => {};
import HomePage from './pages/HomePage';
import VideoAdvertCreator from './pages/VideoAdvertCreator';
import CampaignsPage from './pages/CampaignsPage';
import CampaignsNewPage from './pages/CampaignsNewPage';
import TemplatesPage from './pages/TemplatesPage';
import CostDashboardPage from './pages/CostDashboardPage';
import ShortsWizardPage from './pages/ShortsWizardPage';
import ShortsDraftPage from './pages/ShortsDraftPage';
import ShortsBuilderPage from './pages/ShortsBuilderPage';
import BatchQueuePage from './pages/BatchQueuePage';
import QueuePage from './pages/QueuePage';
import LongformWorkbenchPage from './pages/LongformWorkbenchPage';
import PublishQueuePage from './pages/PublishQueuePage';
import MovinMartinMockupPage from './pages/MovinMartinMockupPage';
import CarouselBuilderPage from './pages/CarouselBuilderPage';
import LandingPagesPage from './pages/LandingPagesPage';
import VoiceProfilesPage from './pages/VoiceProfilesPage';
import SeriesPage from './pages/SeriesPage';
import TopicReviewPage from './pages/TopicReviewPage';
import StoryboardsPage from './pages/StoryboardsPage';
import StoryboardGuidePage from './pages/StoryboardGuidePage';
import StoryboardWorkspace from './pages/StoryboardWorkspace';
import StoryboardReviewPage from './pages/StoryboardReviewPage';
import SettingsAccountsPage from './pages/SettingsAccountsPage';
import AdsManagerPage from './pages/AdsManagerPage';
import AdBriefEditor from './pages/AdBriefEditor';
import AdCampaignEditor from './pages/AdCampaignEditor';
import LoraGuidePage from './pages/LoraGuidePage';
import TurnaroundGuidePage from './pages/TurnaroundGuidePage';
import AdsManagerGuidePage from './pages/AdsManagerGuidePage';
import MotionTransferGuidePage from './pages/MotionTransferGuidePage';
import StudioPage from './pages/StudioPage';
import StudioPlanDetailPage from './pages/StudioPlanDetailPage';
import StudioReviewPage from './pages/StudioReviewPage';
import StudioRecordPage from './pages/StudioRecordPage';
import StudioCampaignNewPage from '@/pages/StudioCampaignNewPage';
import PodcastsPage from './pages/PodcastsPage';
import PodcastSeriesPage from './pages/PodcastSeriesPage';
import PodcastEpisodePage from './pages/PodcastEpisodePage';
import EmailSequencesPage from './pages/EmailSequencesPage';
import EmailSequenceEditor from './pages/EmailSequenceEditor';
import EducatePage from './pages/EducatePage';
import LearnPage from './pages/LearnPage';
import BriefsListPage from './pages/BriefsListPage';
import BriefWizardPage from './pages/BriefWizardPage';
import BriefDetailPage from './pages/BriefDetailPage';
import FlowsListPage from './pages/FlowsListPage';
import FlowBuilderPage from './pages/FlowBuilderPage';
import CampaignCreatorPage from './pages/CampaignCreatorPage';
import FlowRunPage from './pages/FlowRunPage';
import ChecklistFlowsPage from './pages/ChecklistFlowsPage';
import ChecklistShortsPage from './pages/ChecklistShortsPage';
import ChecklistStoryboardPage from './pages/ChecklistStoryboardPage';
import AdDiscoveryPage from './pages/AdDiscoveryPage';
import AdIntelligencePage from './pages/AdIntelligencePage';
import AutopsyPage from './pages/AutopsyPage';
import AgencyPage from './pages/AgencyPage';
import BrandProvisionerPage from './pages/BrandProvisionerPage';
import TopicalMapPage from './pages/TopicalMapPage';
import WorkspacePage from './pages/WorkspacePage';
import WorkspaceRunPage from './pages/WorkspaceRunPage';
import WorkspaceApprovalPage from './pages/WorkspaceApprovalPage';
import BrandKitPage from './pages/BrandKitPage';
import { Loader2 } from 'lucide-react';

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <Loader2 className="w-8 h-8 animate-spin text-[#2C666E]" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/" replace />;
  }

  return children;
}

function YouTubeRedirectHandler() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  useEffect(() => {
    if (searchParams.get('youtube_connected') === '1') {
      toast.success(`YouTube connected for ${searchParams.get('brand') || 'brand'}!`);
      navigate(window.location.pathname, { replace: true });
    }
    if (searchParams.get('youtube_error')) {
      toast.error(`YouTube connection failed: ${searchParams.get('youtube_error')}`);
      navigate(window.location.pathname, { replace: true });
    }
  }, [searchParams, navigate]);

  return null;
}

function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
      <AuthProvider>
        <ActiveBrandProvider>
        <CommandCenterProvider>
        <YouTubeRedirectHandler />
        <Routes>
          {/* Public marketing home */}
          <Route path="/" element={<HomePage />} />

          {/* Public storyboard review — no auth */}
          <Route path="/review/:token" element={<StoryboardReviewPage />} />

          {/* Public proposal pages — no auth, isolated from app */}
          <Route path="/proposals/movin-martin-website-mockup" element={<MovinMartinMockupPage />} />

          {/* Protected studio */}
          <Route
            path="/studio"
            element={
              <ProtectedRoute>
                <VideoAdvertCreator />
              </ProtectedRoute>
            }
          />

          <Route
            path="/brand-kit"
            element={
              <ProtectedRoute>
                <BrandKitPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/campaigns"
            element={
              <ProtectedRoute>
                <CampaignsPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/campaigns/new"
            element={
              <ProtectedRoute>
                <CampaignsNewPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/templates"
            element={
              <ProtectedRoute>
                <TemplatesPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/costs"
            element={
              <ProtectedRoute>
                <CostDashboardPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/shorts/workbench"
            element={
              <ProtectedRoute>
                <ShortsBuilderPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/shorts/builder"
            element={<Navigate to="/shorts/workbench" replace />}
          />
          <Route
            path="/shorts/batch"
            element={
              <ProtectedRoute>
                <BatchQueuePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/shorts/batch/:batchId"
            element={
              <ProtectedRoute>
                <BatchQueuePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/queue"
            element={
              <ProtectedRoute>
                <QueuePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/longform/workbench"
            element={
              <ProtectedRoute>
                <LongformWorkbenchPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/publish"
            element={
              <ProtectedRoute>
                <PublishQueuePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/shorts/new"
            element={<Navigate to="/shorts/workbench" replace />}
          />
          <Route
            path="/shorts/draft/:draftId"
            element={
              <ProtectedRoute>
                <ShortsDraftPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/content-studio"
            element={
              <ProtectedRoute>
                <StudioPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/studio/plans/:planId"
            element={
              <ProtectedRoute>
                <StudioPlanDetailPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/studio/plans/:planId/record"
            element={
              <ProtectedRoute>
                <StudioRecordPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/studio/plans/:id/review"
            element={
              <ProtectedRoute>
                <StudioReviewPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/studio/campaign/new"
            element={
              <ProtectedRoute>
                <StudioCampaignNewPage />
              </ProtectedRoute>
            }
          />

          {/* /posts and legacy /linkedin, /social routes removed in clean-slate.
              The unified Workspace replaces them — step 5 of the brand-kit-driven plan. */}
          <Route
            path="/workspace"
            element={
              <ProtectedRoute>
                <WorkspacePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/workspace/runs/:id"
            element={
              <ProtectedRoute>
                <WorkspaceRunPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/workspace/runs/:id/approve"
            element={
              <ProtectedRoute>
                <WorkspaceApprovalPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/carousels/:id"
            element={
              <ProtectedRoute>
                <CarouselBuilderPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/carousels"
            element={
              <ProtectedRoute>
                <CarouselBuilderPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/landing-pages"
            element={
              <ProtectedRoute>
                <LandingPagesPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/voice-profiles"
            element={
              <ProtectedRoute>
                <VoiceProfilesPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/series"
            element={
              <ProtectedRoute>
                <SeriesPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/topics"
            element={
              <ProtectedRoute>
                <TopicReviewPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/podcasts/:seriesId/:episodeId"
            element={
              <ProtectedRoute>
                <PodcastEpisodePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/podcasts/:seriesId"
            element={
              <ProtectedRoute>
                <PodcastSeriesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/podcasts"
            element={
              <ProtectedRoute>
                <PodcastsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/emails/:id"
            element={
              <ProtectedRoute>
                <EmailSequenceEditor />
              </ProtectedRoute>
            }
          />
          <Route
            path="/emails"
            element={
              <ProtectedRoute>
                <EmailSequencesPage />
              </ProtectedRoute>
            }
          />

          <Route path="/storyboards/guide" element={<Navigate to="/learn?tab=storyboards" replace />} />
          <Route
            path="/storyboards/:id"
            element={
              <ProtectedRoute>
                <StoryboardWorkspace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/storyboards"
            element={
              <ProtectedRoute>
                <StoryboardsPage />
              </ProtectedRoute>
            }
          />

          <Route path="/ads/intelligence" element={<ProtectedRoute><AdIntelligencePage /></ProtectedRoute>} />
          <Route path="/ads/discover" element={<ProtectedRoute><AdIntelligencePage /></ProtectedRoute>} />
          <Route path="/autopsy" element={<ProtectedRoute><AutopsyPage /></ProtectedRoute>} />
          <Route
            path="/ads"
            element={
              <ProtectedRoute>
                <AdsManagerPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ads/:id/brief"
            element={
              <ProtectedRoute>
                <AdBriefEditor />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ads/:id"
            element={
              <ProtectedRoute>
                <AdCampaignEditor />
              </ProtectedRoute>
            }
          />

          {/* Command Center */}
          <Route path="/command-center" element={<ProtectedRoute><CommandCenterPage /></ProtectedRoute>} />

          {/* Unified learn page */}
          <Route
            path="/learn"
            element={
              <ProtectedRoute>
                <LearnPage />
              </ProtectedRoute>
            }
          />

          {/* Motion Transfer guide — also accessible via /learn?tab=motion */}
          <Route path="/motion" element={<Navigate to="/learn?tab=motion" replace />} />

          {/* Redirects from old guide routes to /learn */}
          <Route path="/lora" element={<Navigate to="/learn?tab=lora" replace />} />
          <Route path="/carousel-educate" element={<Navigate to="/learn?tab=carousels" replace />} />
          <Route path="/turnaround-educate" element={<Navigate to="/learn?tab=turnaround" replace />} />
          <Route path="/adsmanager-educate" element={<Navigate to="/learn?tab=ads" replace />} />
          <Route path="/educate" element={<Navigate to="/learn" replace />} />
          <Route path="/video-production" element={<Navigate to="/learn?tab=video" replace />} />

          <Route
            path="/settings/accounts"
            element={
              <ProtectedRoute>
                <SettingsAccountsPage />
              </ProtectedRoute>
            }
          />

          {/* Agency Mode */}
          <Route path="/agency" element={<ProtectedRoute><AgencyPage /></ProtectedRoute>} />

          {/* Client Briefs */}
          <Route path="/briefs" element={<ProtectedRoute><BriefsListPage /></ProtectedRoute>} />
          <Route path="/briefs/new" element={<ProtectedRoute><BriefWizardPage /></ProtectedRoute>} />
          <Route path="/briefs/:id" element={<ProtectedRoute><BriefDetailPage /></ProtectedRoute>} />
          <Route path="/briefs/:id/edit" element={<ProtectedRoute><BriefWizardPage /></ProtectedRoute>} />

          {/* Automation Flows */}
          <Route path="/flows" element={<ProtectedRoute><FlowsListPage /></ProtectedRoute>} />
          <Route path="/flows/campaigns/new" element={<ProtectedRoute><CampaignCreatorPage /></ProtectedRoute>} />
          <Route path="/flows/new" element={<ProtectedRoute><FlowBuilderPage /></ProtectedRoute>} />
          <Route path="/flows/:id" element={<ProtectedRoute><FlowBuilderPage /></ProtectedRoute>} />
          <Route path="/flows/:id/input" element={<ProtectedRoute><FlowRunPage /></ProtectedRoute>} />
          <Route path="/flows/:id/run/:executionId" element={<ProtectedRoute><FlowBuilderPage /></ProtectedRoute>} />
          <Route path="/checklist-flows" element={<ProtectedRoute><ChecklistFlowsPage /></ProtectedRoute>} />
          <Route path="/checklist-shorts" element={<ProtectedRoute><ChecklistShortsPage /></ProtectedRoute>} />
          <Route path="/checklist-storyboard" element={<ProtectedRoute><ChecklistStoryboardPage /></ProtectedRoute>} />

          <Route path="/brands/new" element={
            <ProtectedRoute>
              <BrandProvisionerPage />
            </ProtectedRoute>
          } />

          <Route path="/topical-map" element={
            <ProtectedRoute>
              <TopicalMapPage />
            </ProtectedRoute>
          } />

          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <Toaster position="bottom-right" />
        <AuthenticatedChatBubble />
        <AuthenticatedReviewWidget />
        <AuthenticatedStudioBadge />
        </CommandCenterProvider>
        </ActiveBrandProvider>
      </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}

// Only render the chat bubble for authenticated users
function AuthenticatedChatBubble() {
  const { user } = useAuth();
  if (!user) return null;
  return <ChatBubble />;
}

function AuthenticatedReviewWidget() {
  const { user } = useAuth();
  if (!user) return null;
  return <ReviewWidget />;
}

function AuthenticatedStudioBadge() {
  const { user } = useAuth();
  if (!user) return null;
  return <StudioNotificationBadge />;
}

export default App;
