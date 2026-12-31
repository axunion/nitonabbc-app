import { Match, Switch } from "solid-js";
import type {
  AnnouncementsSectionData,
  AnySection,
  AssignmentsSectionData,
  AttendanceSectionData,
  BirthdaysSectionData,
  FinancialSummarySectionData,
  Member,
  MonthlySongSectionData,
  ScriptureQuotesSectionData,
  SectionTemplate,
  ServiceMetaSectionData,
  TextBlockSectionData,
  UpcomingEventsSectionData,
  WeeklyPrayerSectionData,
  WeeklyVerseSectionData,
  WorshipProgramSectionData,
} from "@/types/bulletin.ts";
import { findSectionTemplate } from "@/utils/bulletin.ts";
import { AnnouncementsView } from "./AnnouncementsView.tsx";
import { AssignmentsView } from "./AssignmentsView.tsx";
import { AttendanceView } from "./AttendanceView.tsx";
import { BirthdaysView } from "./BirthdaysView.tsx";
import { FinancialSummaryView } from "./FinancialSummaryView.tsx";
import { MonthlySongView } from "./MonthlySongView.tsx";
import { ScriptureQuotesView } from "./ScriptureQuotesView.tsx";
import { ServiceMetaView } from "./ServiceMetaView.tsx";
import { TextBlockView } from "./TextBlockView.tsx";
import { UpcomingEventsView } from "./UpcomingEventsView.tsx";
import { WeeklyPrayerView } from "./WeeklyPrayerView.tsx";
import { WeeklyVerseView } from "./WeeklyVerseView.tsx";
import { WorshipProgramView } from "./WorshipProgramView.tsx";

type Props = {
  section: AnySection;
  template: SectionTemplate[];
  members: Member[] | undefined;
};

export function SectionView(props: Props) {
  const weeklyPrayerDays = () => {
    const tmpl = findSectionTemplate(props.template, props.section.id);
    return tmpl?.type === "weekly-prayer" && tmpl.config.days.length > 0
      ? tmpl.config.days
      : undefined;
  };

  // Unknown section types match nothing and are skipped
  return (
    <Switch>
      <Match when={props.section.type === "worship-program"}>
        <WorshipProgramView
          section={props.section as WorshipProgramSectionData}
          template={props.template}
          members={props.members}
        />
      </Match>
      <Match when={props.section.type === "announcements"}>
        <AnnouncementsView
          section={props.section as AnnouncementsSectionData}
        />
      </Match>
      <Match when={props.section.type === "assignments"}>
        <AssignmentsView
          section={props.section as AssignmentsSectionData}
          members={props.members}
        />
      </Match>
      <Match when={props.section.type === "weekly-verse"}>
        <WeeklyVerseView section={props.section as WeeklyVerseSectionData} />
      </Match>
      <Match when={props.section.type === "monthly-song"}>
        <MonthlySongView section={props.section as MonthlySongSectionData} />
      </Match>
      <Match when={props.section.type === "text-block"}>
        <TextBlockView section={props.section as TextBlockSectionData} />
      </Match>
      <Match when={props.section.type === "weekly-prayer"}>
        <WeeklyPrayerView
          section={props.section as WeeklyPrayerSectionData}
          templateDays={weeklyPrayerDays()}
        />
      </Match>
      <Match when={props.section.type === "upcoming-events"}>
        <UpcomingEventsView
          section={props.section as UpcomingEventsSectionData}
        />
      </Match>
      <Match when={props.section.type === "birthdays"}>
        <BirthdaysView section={props.section as BirthdaysSectionData} />
      </Match>
      <Match when={props.section.type === "scripture-quotes"}>
        <ScriptureQuotesView
          section={props.section as ScriptureQuotesSectionData}
        />
      </Match>
      <Match when={props.section.type === "attendance"}>
        <AttendanceView
          section={props.section as AttendanceSectionData}
          template={props.template}
        />
      </Match>
      <Match when={props.section.type === "service-meta"}>
        <ServiceMetaView
          section={props.section as ServiceMetaSectionData}
          template={props.template}
        />
      </Match>
      <Match when={props.section.type === "financial-summary"}>
        <FinancialSummaryView
          section={props.section as FinancialSummarySectionData}
          template={props.template}
        />
      </Match>
    </Switch>
  );
}
