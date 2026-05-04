/**
 * Resolver (Forge function) backs `invoke(...)` calls from the UI Kit frontend.
 *
 * Each `resolver.define('name', handler)` exposes a keyed function the client can call.
 * Handlers receive `{ payload, context }` where `context` is the invocation context
 * (cloud/site IDs, siteUrl, etc.).
 *
 * Jira calls use `api.asUser().requestJira(...)` so the action runs with the
 * current user's Jira permissions (see AGENTS.md).
 */
import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';

const resolver = new Resolver();

/**
 * Replace with a project key that exists on your Jira site (e.g. "DEMO", "SCRUM").
 * The Create Issue dialog only asks for summary + issue type; the project is fixed here
 * so the exercise stays small. Change this before testing.
 */
const JIRA_PROJECT_KEY = 'SCRUM';

/**
 * Parses a Jira REST error payload into a short string for the UI.
 */
async function parseJiraError(response) {
  let bodyText = '';
  try {
    bodyText = await response.text();
  } catch (_) {
    return `Jira API error (${response.status})`;
  }
  try {
    const data = JSON.parse(bodyText);
    if (Array.isArray(data.errorMessages) && data.errorMessages.length > 0) {
      return data.errorMessages.join(' ');
    }
    if (data.errors && typeof data.errors === 'object') {
      return Object.entries(data.errors)
        .map(([k, v]) => `${k}: ${v}`)
        .join('; ');
    }
  } catch (_) {
    // fall through
  }
  return bodyText || `Jira API error (${response.status})`;
}

/**
 * Lists issue types for `JIRA_PROJECT_KEY` so the modal can populate the dropdown.
 *
 * Jira Cloud `GET /rest/api/3/issuetype/project` only accepts query param `projectId`
 * (numeric id), not project key — missing id yields "A project id is required."
 * We therefore load the project first (`/rest/api/3/project/{key}`) and pass `project.id`.
 *
 * Sub-task types are omitted because they usually cannot be created as normal issues.
 */
resolver.define('listIssueTypes', async () => {
  if (!JIRA_PROJECT_KEY || JIRA_PROJECT_KEY === 'YOUR_PROJECT_KEY') {
    throw new Error(
      'Configure JIRA_PROJECT_KEY in src/resolvers/index.js with a real Jira project key.',
    );
  }

  const projectRes = await api.asUser().requestJira(route`/rest/api/3/project/${JIRA_PROJECT_KEY}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (!projectRes.ok) {
    throw new Error(await parseJiraError(projectRes));
  }

  const project = await projectRes.json();
  const projectId = project.id;

  const response = await api.asUser().requestJira(
    route`/rest/api/3/issuetype/project?projectId=${projectId}`,
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
    },
  );

  if (!response.ok) {
    throw new Error(await parseJiraError(response));
  }

  const issueTypes = await response.json();
  return issueTypes
    .filter((t) => !t.subtask)
    .map((t) => ({ id: String(t.id), name: t.name }));
});

/**
 * Creates a Jira issue via REST `POST /rest/api/3/issue` (Forge route below).
 *
 * Payload from UI: `{ summary, issueTypeId }`
 * Returns `{ key, browseUrl }` so the frontend can render a stable link into Jira.
 */
resolver.define('createIssue', async (req) => {
  const { summary, issueTypeId } = req.payload || {};

  if (!JIRA_PROJECT_KEY || JIRA_PROJECT_KEY === 'YOUR_PROJECT_KEY') {
    throw new Error(
      'Configure JIRA_PROJECT_KEY in src/resolvers/index.js with a real Jira project key.',
    );
  }
  if (!summary || typeof summary !== 'string' || !summary.trim()) {
    throw new Error('Summary is required.');
  }
  if (!issueTypeId) {
    throw new Error('Issue type is required.');
  }

  const response = await api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      fields: {
        project: { key: JIRA_PROJECT_KEY },
        summary: summary.trim(),
        issuetype: { id: issueTypeId },
      },
    }),
  });

  const data = await response.json();

  if (!response.ok) {
    let message = `Jira API error (${response.status})`;
    if (Array.isArray(data.errorMessages) && data.errorMessages.length > 0) {
      message = data.errorMessages.join(' ');
    } else if (data.errors && typeof data.errors === 'object') {
      message = Object.entries(data.errors)
        .map(([k, v]) => `${k}: ${v}`)
        .join('; ');
    }
    throw new Error(message);
  }

  const siteUrl = req.context?.siteUrl || '';
  let browseUrl = '';
  try {
    if (siteUrl) {
      const origin = new URL(siteUrl).origin;
      browseUrl = `${origin}/browse/${data.key}`;
    }
  } catch (_) {
    browseUrl = '';
  }

  return { key: data.key, browseUrl };
});

export const handler = resolver.getDefinitions();
