import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client.js';
import ApplicationForm from './ApplicationForm.jsx';

describe('ApplicationForm', () => {
  it('shows field errors and does not submit when required fields are empty', async () => {
    const onSubmit = vi.fn();
    render(<ApplicationForm onSubmit={onSubmit} />);

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText('Company is required')).toBeInTheDocument();
    expect(screen.getByText('Role is required')).toBeInTheDocument();
    expect(screen.getByLabelText(/company/i)).toHaveAttribute('aria-invalid', 'true');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('clears a field error as soon as the user types in that field', async () => {
    render(<ApplicationForm onSubmit={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await userEvent.type(screen.getByLabelText(/company/i), 'A');
    expect(screen.queryByText('Company is required')).not.toBeInTheDocument();
    expect(screen.getByText('Role is required')).toBeInTheDocument();
  });

  it('submits a trimmed payload with empty dates as null', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ApplicationForm onSubmit={onSubmit} />);

    await userEvent.type(screen.getByLabelText(/company/i), '  Acme  ');
    await userEvent.type(screen.getByLabelText(/role/i), 'Intern');
    await userEvent.selectOptions(screen.getByLabelText('Status'), 'interviewing');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSubmit).toHaveBeenCalledWith({
      company: 'Acme',
      role: 'Intern',
      status: 'interviewing',
      location: '',
      workMode: 'onsite',
      jobUrl: '',
      appliedOn: null,
      followUpOn: null,
      notes: '',
    });
  });

  it('shows errors returned by the API on the matching fields', async () => {
    const onSubmit = vi.fn().mockRejectedValue(
      new ApiError('Validation failed', 400, [{ field: 'role', message: 'Role is too fancy' }]),
    );
    render(<ApplicationForm onSubmit={onSubmit} />);

    await userEvent.type(screen.getByLabelText(/company/i), 'Acme');
    await userEvent.type(screen.getByLabelText(/role/i), 'Intern');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Role is too fancy')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Validation failed');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });
});
