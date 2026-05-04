import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Stack,
  Text,
  Modal,
  ModalBody,
  ModalFooter,
  Label,
  Textfield,
  Select,
  Form,
  FormFooter,
  LoadingButton,
  SectionMessage,
  Link,
  Spinner,
  ErrorMessage,
} from '@forge/react';
import { view, invoke } from '@forge/bridge';

const App = () => {
  /** Value from context.extension.selectedText — used to initialise Summary. */
  const [summary, setSummary] = useState('');
  /** Select value shape required by Forge UI Kit (react-select option). */
  const [issueTypeValue, setIssueTypeValue] = useState(undefined);
  const [issueTypeOptions, setIssueTypeOptions] = useState([]);
  const [loadingIssueTypes, setLoadingIssueTypes] = useState(true);
  /** Failed to load issue types before the modal is usable */
  const [loadError, setLoadError] = useState(undefined);
  const [submitError, setSubmitError] = useState(undefined);

  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState(undefined);

  /** When false, modal is dismissed (and Forge view closed). */
  const [surfaceOpen, setSurfaceOpen] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      setLoadingIssueTypes(true);
      setLoadError(undefined);
      try {
        const context = await view.getContext();
        const text = context.extension?.selectedText ?? '';
        if (!cancelled) {
          setSummary(text);
        }

        const types = await invoke('listIssueTypes');
        if (!cancelled) {
          const options = (types || []).map((t) => ({
            label: t.name,
            value: t.id,
          }));
          setIssueTypeOptions(options);
          if (options.length > 0) {
            setIssueTypeValue(options[0]);
          }
        }
      } catch (e) {
        if (!cancelled) {
          setLoadError(e?.message || String(e));
        }
      } finally {
        if (!cancelled) {
          setLoadingIssueTypes(false);
        }
      }
    };

    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  /** Close Forge UI surface when the modal is dismissed. */
  const handleModalClose = useCallback(async () => {
    setSurfaceOpen(false);
    try {
      await view.close();
    } catch (_) {
      // Closing is best-effort; ignore if unsupported in this sandbox.
    }
  }, []);

  const handleSubmit = useCallback(async () => {
    if (created) return;
    setSubmitError(undefined);

    if (!summary || !summary.trim()) {
      setSubmitError('Summary cannot be empty.');
      return;
    }
    if (!issueTypeValue) {
      setSubmitError('Please choose an issue type.');
      return;
    }

    setCreating(true);
    try {
      const result = await invoke('createIssue', {
        summary: summary.trim(),
        issueTypeId: issueTypeValue.value,
      });
      setCreated(result);
    } catch (e) {
      setSubmitError(e?.message || String(e));
    } finally {
      setCreating(false);
    }
  }, [created, summary, issueTypeValue]);

  if (!surfaceOpen) {
    return null;
  }

  return (
    <Modal
      title="Create Jira issue"
      onClose={handleModalClose}
      shouldScrollInViewport
      width="medium"
      label="Create Jira issue"
    >
      <Form onSubmit={handleSubmit}>
        <ModalBody>
          <Stack space="space.250">
            {loadError ? (
              <SectionMessage appearance="error" title="Could not prepare the form">
                <Text>{loadError}</Text>
              </SectionMessage>
            ) : null}

            {loadingIssueTypes ? (
              <Spinner label="Loading Jira issue types" />
            ) : null}

            {submitError ? <ErrorMessage>{submitError}</ErrorMessage> : null}

            {created ? (
              <SectionMessage appearance="success" title="Issue created">
                {created.browseUrl ? (
                  <Text>
                    Open the new issue:{' '}
                    <Link href={created.browseUrl} openNewTab>
                      {created.key}
                    </Link>
                  </Text>
                ) : (
                  <Text>Open the new issue (no URL in context): {created.key}</Text>
                )}
              </SectionMessage>
            ) : null}

            {/* Keep fields visible while loading so layout stays predictable; spinner above blocks interaction */}
            {!created ? (
              <>
                <Stack space="space.100">
                  <Label labelFor="summary-field">Summary</Label>
                  <Textfield
                    id="summary-field"
                    name="summary"
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    placeholder="Describe the issue (pre-filled from your selection)"
                    isRequired
                    isDisabled={loadingIssueTypes || Boolean(loadError)}
                  />
                </Stack>

                <Stack space="space.100">
                  <Label labelFor="issue-type-select">Issue type</Label>
                  <Select
                    inputId="issue-type-select"
                    name="issueType"
                    placeholder="Choose an issue type"
                    options={issueTypeOptions}
                    value={issueTypeValue}
                    onChange={setIssueTypeValue}
                    isLoading={loadingIssueTypes}
                    isDisabled={
                      loadingIssueTypes || Boolean(loadError) || issueTypeOptions.length === 0
                    }
                    isRequired
                  />
                  {!loadingIssueTypes && issueTypeOptions.length === 0 && !loadError ? (
                    <Text>No issue types found for JIRA_PROJECT_KEY. Check resolver config.</Text>
                  ) : null}
                </Stack>
              </>
            ) : null}
          </Stack>
        </ModalBody>
        <ModalFooter>
          <FormFooter>
            <LoadingButton
              appearance="primary"
              type="submit"
              isLoading={creating}
              isDisabled={
                Boolean(created) || Boolean(loadError) || loadingIssueTypes || issueTypeOptions.length === 0
              }
            >
              Create in Jira
            </LoadingButton>
          </FormFooter>
        </ModalFooter>
      </Form>
    </Modal>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
