import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import LandingPage from '../app/page';

describe('ClientSphere Landing Page', () => {
  it('renders brand name and role workspaces', () => {
    render(<LandingPage />);
    expect(screen.getByText('ClientSphere')).toBeTruthy();
    expect(screen.getByText('CRM Admin')).toBeTruthy();
    expect(screen.getByText('Sales Rep')).toBeTruthy();
  });
});
