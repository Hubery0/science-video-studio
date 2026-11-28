import React from 'react';
import {Composition, registerRoot} from 'remotion';
import {projectSchema} from '../engine/schema.mjs';
import example from '../examples/moon.json';
import {ScienceVideo, type VideoProps} from './scenes';

const defaults: VideoProps = {project: projectSchema.parse(example), assets: {}};

const Root: React.FC = () => <Composition
  id="ScienceVideo"
  component={ScienceVideo}
  durationInFrames={1008}
  fps={24}
  width={1280}
  height={720}
  defaultProps={defaults}
  calculateMetadata={({props}: {props: VideoProps}) => {
    const p = projectSchema.parse(props.project);
    return {width: p.width, height: p.height, fps: p.fps, durationInFrames: p.scenes.reduce((n, s) => n + Math.round(s.durationSeconds * p.fps), 0)};
  }}
/>;

registerRoot(Root);
