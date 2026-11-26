import { Redirect } from 'expo-router';
import React from 'react';

export default function EntryIndex() {
  return <Redirect href="/(auth)/splash" />;
}
