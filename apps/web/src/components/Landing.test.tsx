import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import LandingPage from '../app/page';

describe('ClientSphere Landing Page', () => {
  it('renders brand heading and primary actions', () => {
    render(<LandingPage />);
    expect(screen.getByText('ClientSphere')).toBeTruthy();
    expect(screen.getAllByText('Register Organization').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Sign In').length).toBeGreaterThan(0);
  });
});
