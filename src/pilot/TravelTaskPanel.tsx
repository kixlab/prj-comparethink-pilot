import { useI18n } from "./i18n";
import type { TravelPlannerTask } from "../../tasks/types";
import TravelDataView from "./TravelDataView";

export default function TravelTaskPanel({
  task,
  onView,
}: {
  task: TravelPlannerTask;
  /** Logs what the participant opens; absent before the task starts. */
  onView?: (view: Record<string, unknown>) => void;
}) {
  const { t } = useI18n();
  return (
    <aside className="task-panel travel-task-panel">
      <h2>{task.title}</h2>
      <p>{task.description}</p>
      <h3>{t("Travel request")}</h3>
      <p className="travel-query">{task.query}</p>
      <dl className="trip-details">
        {task.trip_details.map((detail) => (
          <div key={detail.label}>
            <dt>{detail.label}</dt>
            <dd>{detail.value}</dd>
          </div>
        ))}
      </dl>
      <h3>{t("Travel data")}</h3>
      <p>{task.reference_notice}</p>
      <TravelDataView
        reference={task.reference_information}
        reviews={task.attraction_reviews}
        onView={onView}
      />
      <h3>{t("Planning rules")}</h3>
      <ul className="state-list planning-rules">
        {task.planning_rules.map((r) => (
          <li key={r.rule}>
            {r.rule}
            {r.details && (
              <ul>
                {r.details.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      <h3>{t("Final itinerary")}</h3>
      <p>{task.final_instruction}</p>
      <details className="source">
        <summary>{t("Task source and adaptation")}</summary>
        {task.source.secondary_sources?.map((source) => (
          <p key={source.repository}>
            {t(
              "Attractions and visitor reviews: RealTravel (Personal Travel Solver, ACL 2025), from the Google Local dataset. Reviews are shown as written and are not translated.",
            )}{" "}
            {source.attribution}
          </p>
        ))}
        <p>
          {t("TravelPlanner · ")}
          {task.source.split}
          {t(" · row ")}
          {task.source.row_index}{" "}
          {t(
            "(zero-based). The original request and all supplied travel options are retained. No reference itinerary is included.",
          )}
        </p>
        <p>
          {t(
            "This task uses the official sole-planning data in a human–AI chat study. It does not run the original tool environment or automatic benchmark evaluation.",
          )}
        </p>
        <p>{task.source.attribution}</p>
        <p>
          {t("Dataset: ")}
          {task.source.dataset}
          {t(". License: ")}
          {task.source.license}.
        </p>
      </details>
    </aside>
  );
}
