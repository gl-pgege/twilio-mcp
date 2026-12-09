import { Module, type DynamicModule } from '@nestjs/common';
import { DatabaseModule } from './database/database.module.js';
import { featureModules, type FeatureName } from './modules/index.js';

const resolveFeatures = (enabled: string) => {
  if (enabled === 'all') return Object.keys(featureModules) as FeatureName[];
  const names = enabled.split(',').map((name) => name.trim());
  const unknown = names.filter((name) => !(name in featureModules));
  if (unknown.length) throw new Error(`Unknown modules in ENABLED_MODULES: ${unknown.join(', ')}`);
  return names as FeatureName[];
};

@Module({})
export class AppModule {
  static register(enabled: string): DynamicModule {
    return {
      module: AppModule,
      imports: [DatabaseModule, ...resolveFeatures(enabled).map((name) => featureModules[name])],
    };
  }
}
