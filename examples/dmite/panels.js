/**
 * Build DmITE listening panels and wire instrument, angle and speaker controls.
 * @module examples/dmite/panels
 */
import { createAngleKnob } from './knob.js';

/**
 * @param {object} options
 * @param {HTMLElement} options.container
 * @param {import('./model.js').Instrument[]} options.instruments
 * @param {number} options.selectedIndex
 * @param {(angle: import('./model.js').Angle) => void} options.onRecordingChange
 * @param {(feed: import('./video-feeds.js').VideoFeed, index: number) => void} options.onVideoChange
 * @param {(canvas: HTMLCanvasElement, status: HTMLElement, index: number) => import('./video-feeds.js').VideoFeed} options.addVideo
 * @param {AbortSignal} options.signal
 */
export function mountListeningPanels({
  container, instruments, selectedIndex, onRecordingChange, onVideoChange, addVideo, signal
}) {
  const template = document.getElementsByTagName('template')[0];
  if (!template) throw new Error('Missing DmITE panel template');
  let selected = selectedIndex;
  const panels = ['Left', 'Center', 'Right'].map((label, index) => {
    const fragment = document.importNode(template.content, true);
    const block = fragment.querySelector('fieldset');
    const legend = fragment.querySelector('legend');
    const radio = fragment.querySelector('input');
    const instrument = fragment.querySelector('select');
    const picture = fragment.querySelector('.picture');
    const canvas = fragment.querySelector('canvas');
    const status = fragment.querySelector('.video-status');
    if (!block || !legend || !radio || !instrument || !(picture instanceof HTMLElement)
      || !(canvas instanceof HTMLCanvasElement) || !(status instanceof HTMLElement)) {
      throw new Error('Missing DmITE panel controls');
    }

    legend.textContent = label;
    radio.checked = index === selected;
    instrument.replaceChildren(...instruments.map((item, itemIndex) => new Option(item.label, String(itemIndex))));
    const angles = () => instruments[Number(instrument.value)].angles;
    const recording = () => angles()[knob.index];
    const changeAngle = () => {
      if (selected === index) onRecordingChange(recording());
    };
    const knob = createAngleKnob({
      angles: angles().map(({ degrees }) => degrees),
      onChange: changeAngle,
      signal
    });
    picture.append(knob.element);
    block.disabled = false;
    const feed = addVideo(canvas, status, Number(instrument.value));
    instrument.addEventListener('change', () => {
      knob.setAngles(angles().map(({ degrees }) => degrees));
      changeAngle();
      onVideoChange(feed, Number(instrument.value));
    }, { signal });
    radio.addEventListener('change', () => {
      selected = index;
      changeAngle();
    }, { signal });
    container.append(fragment);
    return { recording };
  });

  return {
    /** @param {number} index @returns {import('./model.js').Angle} */
    recordingAt(index) {
      const panel = panels[index];
      if (!panel) throw new RangeError('Invalid DmITE panel index');
      return panel.recording();
    }
  };
}
